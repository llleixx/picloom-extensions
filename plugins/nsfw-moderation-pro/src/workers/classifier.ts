import { readFile } from "node:fs/promises";
import * as ort from "onnxruntime-web/wasm";

declare const self: Worker;

const IMAGE_SIZE = 448;
const PIXEL_COUNT = IMAGE_SIZE * IMAGE_SIZE;
const EXPECTED_BYTES = PIXEL_COUNT * 3;
const MEAN_R = 0.48145466;
const MEAN_G = 0.4578275;
const MEAN_B = 0.40821073;
const STD_R = 0.26862954;
const STD_G = 0.26130258;
const STD_B = 0.27577711;

type WorkerRequest =
  | { type: "init"; wasmPath: string; modelPath: string }
  | { type: "classify"; pixels: Uint8Array };

function softmax4(logits: Float32Array): [number, number, number, number] {
  const max = Math.max(logits[0]!, logits[1]!, logits[2]!, logits[3]!);
  const e0 = Math.exp(logits[0]! - max);
  const e1 = Math.exp(logits[1]! - max);
  const e2 = Math.exp(logits[2]! - max);
  const e3 = Math.exp(logits[3]! - max);
  const sum = e0 + e1 + e2 + e3;
  return [e0 / sum, e1 / sum, e2 / sum, e3 / sum];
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
        chw[i] = (pixels[base]! / 255 - MEAN_R) / STD_R;
        chw[PIXEL_COUNT + i] = (pixels[base + 1]! / 255 - MEAN_G) / STD_G;
        chw[PIXEL_COUNT * 2 + i] = (pixels[base + 2]! / 255 - MEAN_B) / STD_B;
      }
      input = new ort.Tensor("float32", chw, [1, 3, IMAGE_SIZE, IMAGE_SIZE]);
      const results = await session.run({ [inputName]: input });
      output = results[outputName];
      const logits = output?.data;
      if (!(logits instanceof Float32Array) || logits.length !== 4) {
        self.postMessage({ type: "error", phase: "inference" });
        return;
      }
      const [neutral, low, medium, high] = softmax4(logits);
      self.postMessage({
        type: "result",
        scores: { neutral, low, medium, high },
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
