import type { FileInput, PostSavePlugin } from "@picloom/plugin-sdk";
import { createMemoryFile } from "@picloom/plugin-sdk/testing";
import { pipelineData } from "../../../tests/services";
import type { Settings } from "../src/runtime";
import type { Scores } from "../src/classifier";

export const settings: Settings = {
  minLevel: "high",
  threshold: 0.5,
  blockAction: "block",
  maxFrames: 5,
  maxContentMiB: 20,
  timeoutMs: 60000,
};

export const safeScores = (): Scores => ({
  neutral: 0.97,
  low: 0.01,
  medium: 0.01,
  high: 0.01,
});

export function file(bytes: Uint8Array): FileInput {
  return createMemoryFile(bytes, {
    byteSize: bytes.length,
    mimeType: null,
    width: null,
    height: null,
  });
}

export function input(
  source: FileInput,
): Parameters<PostSavePlugin["process"]>[0] {
  return {
    operationId: "task:step",
    record: {
      id: "file",
      createdAt: 1,
      origin: { kind: "upload", userId: null },
      ownerId: null,
      organization: { tags: [], collections: [] },
    },
    url: "/i/test",
    publicPath: "/i/test",
    currentDisposition: "pass",
    previousResults: [],
    limits: { maxDimension: 20000, maxPixels: 40000000 },
    async writeOutput() {
      throw new Error("Unexpected image replacement");
    },
    file: source,
  };
}

export function context(
  signal = new AbortController().signal,
): Parameters<PostSavePlugin["process"]>[1] {
  return {
    signal,
    requestId: "test",
    log() {},
    data: pipelineData(),
    organization: {
      async listTags() {
        return { items: [], total: 0 };
      },
      async listCollections() {
        return { items: [], total: 0 };
      },
      async ensureTag() {
        throw Error("Unexpected organization write");
      },
      async ensureCollection() {
        throw Error("Unexpected organization write");
      },
    },
  };
}
