import { PluginError } from "@picloom/plugin-sdk";

export const IMAGE_SIZE = 448;
export const classes = ["neutral", "low", "medium", "high"] as const;
export const riskLevels = ["high", "medium", "low"] as const;
export type ClassName = (typeof classes)[number];
export type RiskLevel = (typeof riskLevels)[number];
export type Scores = Record<ClassName, number>;

export interface WorkerAssets {
  readonly wasmPath: string;
  readonly modelPath: string;
}

export interface Classifier {
  classify(pixels: Uint8Array, signal: AbortSignal): Promise<Scores>;
  dispose(): void;
}

export function cumulativeScore(scores: Scores, minLevel: RiskLevel): number {
  if (minLevel === "high") return scores.high;
  if (minLevel === "medium") return Math.min(1, scores.medium + scores.high);
  return Math.min(1, scores.low + scores.medium + scores.high);
}

export function readScores(value: unknown): Scores {
  const invalid = () =>
    new PluginError("INVALID_DATA", "Invalid NSFW model output");
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw invalid();
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).length !== classes.length) throw invalid();
  const result = {} as Scores;
  let sum = 0;
  for (const name of classes) {
    const prob = raw[name];
    if (
      typeof prob !== "number" ||
      !Number.isFinite(prob) ||
      prob < 0 ||
      prob > 1
    )
      throw invalid();
    result[name] = prob;
    sum += prob;
  }
  if (Math.abs(sum - 1) > 1e-3) throw invalid();
  return result;
}

/** One request at a time; the runtime owns serialization across whole files. */
export class WorkerClassifier implements Classifier {
  private worker?: Worker;
  private ready = false;
  private rejectPending?: (error: unknown) => void;

  constructor(
    private readonly createWorker: () => Worker,
    private readonly resolveAssets: () => Promise<WorkerAssets>,
  ) {}

  private stop() {
    const worker = this.worker;
    this.worker = undefined;
    this.ready = false;
    worker?.terminate();
  }

  private exchange(
    signal: AbortSignal,
    request:
      | { type: "init"; wasmPath: string; modelPath: string }
      | { type: "classify"; pixels: Uint8Array },
  ): Promise<unknown> {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      const finish = (error?: unknown, value?: unknown) => {
        if (this.rejectPending !== fail) return;
        this.rejectPending = undefined;
        signal.removeEventListener("abort", abort);
        if (error !== undefined) {
          this.stop();
          reject(error);
        } else resolve(value);
      };
      const fail = (error: unknown) => finish(error);
      const abort = () => fail(signal.reason);
      this.rejectPending = fail;
      signal.addEventListener("abort", abort, { once: true });
      try {
        if (!this.worker) {
          this.worker = this.createWorker();
          this.worker.onerror = () => {
            if (this.worker !== worker) return;
            const error = new PluginError(
              "FAILED",
              "NSFW worker exited unexpectedly",
              { retryable: true },
            );
            if (this.rejectPending) this.rejectPending(error);
            else this.stop();
          };
          this.worker.addEventListener("close", () => {
            if (this.worker !== worker) return;
            const error = new PluginError(
              "FAILED",
              "NSFW worker exited unexpectedly",
              { retryable: true },
            );
            if (this.rejectPending) this.rejectPending(error);
            else this.stop();
          });
        }
        const worker = this.worker;
        worker.onmessage = ({ data }) => {
          if (data?.type === "error") {
            fail(
              new PluginError(
                "FAILED",
                data.phase === "load"
                  ? "NSFW model could not be loaded"
                  : "NSFW inference failed",
              ),
            );
          } else if (request.type === "init" && data?.type === "ready") {
            this.ready = true;
            finish(undefined);
          } else if (request.type === "classify" && data?.type === "result") {
            finish(undefined, data.scores);
          } else
            fail(
              new PluginError("INVALID_DATA", "Invalid NSFW worker response"),
            );
        };
        worker.postMessage(request);
      } catch {
        fail(new PluginError("FAILED", "NSFW worker could not be started"));
      }
    });
  }

  async classify(pixels: Uint8Array, signal: AbortSignal) {
    if (!this.ready) {
      let assets: WorkerAssets;
      try {
        assets = await this.resolveAssets();
      } catch {
        throw new PluginError(
          "FAILED",
          "NSFW model assets could not be resolved",
        );
      }
      signal.throwIfAborted();
      await this.exchange(signal, { type: "init", ...assets });
    }
    const result = await this.exchange(signal, { type: "classify", pixels });
    try {
      return readScores(result);
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  dispose() {
    this.rejectPending?.(
      new PluginError("FAILED", "NSFW instance was disposed"),
    );
    this.stop();
  }
}
