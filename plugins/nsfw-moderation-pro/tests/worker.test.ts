import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { prepareAssets } from "../scripts/prepare-assets";
import { IMAGE_SIZE, WorkerClassifier, readScores } from "../src/classifier";
import { safeScores } from "./helpers";

const root = fileURLToPath(new URL("../", import.meta.url));
const pixels = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * 3).fill(128);
const dummyAssets = async () => ({
  wasmPath: join(root, "assets", "ort-wasm-simd-threaded.wasm"),
  modelPath: join(root, "assets", "model.onnx"),
});

function createInlineWorkerFactory(source: string) {
  const urls = new Set<string>();
  return {
    create() {
      const url = URL.createObjectURL(
        new Blob([source], { type: "application/javascript" }),
      );
      urls.add(url);
      return new Worker(url);
    },
    cleanup() {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    },
  };
}

test("invalid or incomplete model predictions cannot pass", () => {
  for (const invalid of [
    null,
    [],
    {},
    { neutral: 1, low: 0, medium: 0 },
    { neutral: 1, low: 0, medium: 0, high: 0, extra: 0 },
    { neutral: NaN, low: 0, medium: 0, high: 1 },
    { neutral: 1.2, low: -0.2, medium: 0, high: 0 },
    { neutral: 0.2, low: 0.2, medium: 0.2, high: 0.2 },
  ]) {
    expect(() => readScores(invalid)).toThrow("Invalid NSFW model output");
  }
});

test("worker load errors and malformed responses are nonretryable; unexpected exit is retryable", async () => {
  for (const [source, expected] of [
    [
      'self.onmessage=()=>postMessage({type:"error",phase:"load"})',
      { code: "FAILED", retryable: false },
    ],
    [
      'self.onmessage=({data})=>postMessage(data.type==="init"?{type:"ready"}:{type:"result",scores:{}})',
      { code: "INVALID_DATA", retryable: false },
    ],
    ["self.onmessage=()=>process.exit(1)", { code: "FAILED", retryable: true }],
  ] as const) {
    const factory = createInlineWorkerFactory(source);
    const classifier = new WorkerClassifier(factory.create, dummyAssets);
    try {
      await expect(
        classifier.classify(pixels, AbortSignal.timeout(2000)),
      ).rejects.toMatchObject(expected);
    } finally {
      classifier.dispose();
      factory.cleanup();
    }
  }
});

test("cancelled worker initialization and inference can be followed by a new worker", async () => {
  const source = `self.onmessage=({data})=>setTimeout(()=>postMessage(data.type==="init"?{type:"ready"}:{type:"result",scores:${JSON.stringify(safeScores())}}),30);`;
  const factory = createInlineWorkerFactory(source);
  const classifier = new WorkerClassifier(factory.create, dummyAssets);
  try {
    await expect(
      classifier.classify(pixels, AbortSignal.timeout(5)),
    ).rejects.toBeInstanceOf(DOMException);
    expect(
      await classifier.classify(pixels, AbortSignal.timeout(2000)),
    ).toEqual(safeScores());
    await expect(
      classifier.classify(pixels, AbortSignal.timeout(5)),
    ).rejects.toBeInstanceOf(DOMException);
    expect(
      await classifier.classify(pixels, AbortSignal.timeout(2000)),
    ).toEqual(safeScores());
  } finally {
    classifier.dispose();
    factory.cleanup();
  }
});

const reusedInCi = (process.env.PICLOOM_REUSED_EXTENSIONS ?? "")
  .split(",")
  .includes("picloom.nsfw-moderation-pro");

test.skipIf(reusedInCi)(
  "real bundled WASM model runs repeatedly without network while the main thread responds",
  async () => {
    await prepareAssets();
    const bundled = await Bun.build({
      entrypoints: [join(root, "src", "workers", "classifier.ts")],
      target: "bun",
      format: "esm",
    });
    expect(bundled.success).toBe(true);
    const source = await bundled.outputs[0]!.text();
    const factory = createInlineWorkerFactory(
      `globalThis.fetch=()=>{throw new Error("Network disabled by test")};\n${source}`,
    );
    const classifier = new WorkerClassifier(factory.create, dummyAssets);
    let ticks = 0;
    const timer = setInterval(() => ticks++, 10);
    try {
      const first = await classifier.classify(
        pixels,
        AbortSignal.timeout(30000),
      );
      expect(Object.keys(first).sort()).toEqual([
        "high",
        "low",
        "medium",
        "neutral",
      ]);
      expect(first.neutral + first.low + first.medium + first.high).toBeCloseTo(
        1,
        5,
      );
      expect(first.neutral).toBeGreaterThan(0.9);
      const before = ticks;
      expect(
        await classifier.classify(pixels, AbortSignal.timeout(30000)),
      ).toEqual(first);
      expect(ticks).toBeGreaterThan(before + 5);
    } finally {
      clearInterval(timer);
      classifier.dispose();
      factory.cleanup();
    }
  },
  45000,
);
