import { readFile } from "node:fs/promises";
import * as ort from "onnxruntime-web/wasm";

declare const self: Worker;

const IMAGE_SIZE = 384;
const PIXEL_COUNT = IMAGE_SIZE * IMAGE_SIZE;
const EXPECTED_BYTES = PIXEL_COUNT * 3;

type WorkerRequest =
  | { type: "init"; wasmPath: string; modelPath: string }
  | { type: "classify"; pixels: Uint8Array };

function softmax2(a: number, b: number): [number, number] {
  const max = Math.max(a, b);
  const ea = Math.exp(a - max);
  const eb = Math.exp(b - max);
  const sum = ea + eb;
  return [ea / sum, eb / sum];
}

let session: ort.InferenceSession | undefined;
let inputName = "";
let outputName = "";

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data?.type === "init") {
    try {
      const [wasmBinary, modelBytes] = await Promise.all([
        readFile(data.wasmPath),
        readFile(data.modelPath),
      ]);
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      ort.env.wasm.wasmBinary = wasmBinary;
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
      inputName = session.inputNames[0]!;
      outputName = session.outputNames[0]!;
      self.postMessage({ type: "ready" });
    } catch {
      self.postMessage({ type: "error", phase: "load" });
    }
    return;
  }

  if (data?.type === "classify") {
    if (
      !session ||
      !(data.pixels instanceof Uint8Array) ||
      data.pixels.byteLength !== EXPECTED_BYTES
    ) {
      self.postMessage({ type: "error", phase: "inference" });
      return;
    }
    let input: ort.Tensor | undefined;
    let output: ort.Tensor | undefined;
    try {
      const chw = new Float32Array(EXPECTED_BYTES);
      const pixels = data.pixels;
      for (let i = 0; i < PIXEL_COUNT; i++) {
        const base = i * 3;
        chw[i] = pixels[base]! / 127.5 - 1;
        chw[PIXEL_COUNT + i] = pixels[base + 1]! / 127.5 - 1;
        chw[PIXEL_COUNT * 2 + i] = pixels[base + 2]! / 127.5 - 1;
      }
      input = new ort.Tensor("float32", chw, [1, 3, IMAGE_SIZE, IMAGE_SIZE]);
      const results = await session.run({ [inputName]: input });
      output = results[outputName];
      const logits = output?.data;
      if (!(logits instanceof Float32Array) || logits.length !== 2) {
        self.postMessage({ type: "error", phase: "inference" });
        return;
      }
      const [nsfw, sfw] = softmax2(logits[0]!, logits[1]!);
      self.postMessage({
        type: "result",
        scores: { NSFW: nsfw, SFW: sfw },
      });
    } catch {
      self.postMessage({ type: "error", phase: "inference" });
    } finally {
      output?.dispose();
      input?.dispose();
    }
    return;
  }

  self.postMessage({ type: "error", phase: "inference" });
};
