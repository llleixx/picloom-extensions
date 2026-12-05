import { definePlugin } from "@picloom/plugin-sdk";
import { createRuntime } from "./runtime";

export default definePlugin({
  id: "picloom.nsfw-moderation-pro",
  version: "1.0.0",
  kind: "processor",
  author: "Picloom",
  defaultLocale: "en-US",
  messages: {
    "en-US": {
      "package.name": "Local NSFW Moderation Pro",
      "package.description":
        "Review images locally with a high-accuracy graded NSFW detector after saving.",
      "settings.minLevel.label": "Minimum risk level",
      "settings.minLevel.description":
        "Each frame sums probabilities at or above this level (for example, Medium+ sums medium and high).",
      "settings.minLevel.high": "Explicit only (High)",
      "settings.minLevel.medium": "Moderate & explicit (Medium+)",
      "settings.minLevel.low": "Mild, moderate & explicit (Low+)",
      "settings.threshold.label": "Threshold",
      "settings.threshold.description":
        "Any sampled frame whose cumulative risk score reaches this threshold is a match.",
      "settings.blockAction.label": "On match",
      "settings.blockAction.block": "Block access",
      "settings.blockAction.delete": "Delete",
      "settings.maxFrames.label": "Maximum sampled frames",
      "settings.maxFrames.description":
        "Evenly sample frame indices, including the first and last; 1 checks only the first. Unsampled frames are not reviewed.",
      "settings.maxContentMiB.label": "Content size limit (MiB)",
      "settings.maxContentMiB.description":
        "Oversized images fail moderation without retry. An error does not automatically block access.",
      "settings.timeoutMs.label": "Timeout (ms)",
      "settings.timeoutMs.description":
        "Covers model loading, reading, decoding and inference after waiting for an execution slot.",
    },
    "zh-CN": {
      "package.name": "本地 NSFW 审核（增强版）",
      "package.description": "图片保存后使用高精度分级 NSFW 模型在本机审核。",
      "settings.minLevel.label": "最低拦截等级",
      "settings.minLevel.description":
        "按单帧达到或高于该等级的累计概率判定（例如选 Medium+ 时累加 medium 与 high）。",
      "settings.minLevel.high": "仅露骨色情（High）",
      "settings.minLevel.medium": "中度及露骨内容（Medium+）",
      "settings.minLevel.low": "轻度性感及以上（Low+）",
      "settings.threshold.label": "命中阈值",
      "settings.threshold.description":
        "任一抽样帧的累计风险分达到阈值即命中；阈值不代表准确率。",
      "settings.blockAction.label": "命中处置",
      "settings.blockAction.block": "屏蔽",
      "settings.blockAction.delete": "删除",
      "settings.maxFrames.label": "最大抽帧数",
      "settings.maxFrames.description":
        "按帧序号均匀取样并包含首尾帧；设为 1 时只审首帧。未抽中的帧不在审核范围内。",
      "settings.maxContentMiB.label": "文件读取上限（MiB）",
      "settings.maxContentMiB.description":
        "超限时审核失败且不重试；审核错误不会自动屏蔽图片。",
      "settings.timeoutMs.label": "执行超时（毫秒）",
      "settings.timeoutMs.description":
        "取得执行名额后开始计时，包含模型加载、读取、解码和推理。",
    },
  },
  stages: {
    post_save: {
      configSchemaVersion: 1,
      configSchema: {
        type: "object",
        properties: {
          minLevel: {
            type: "string",
            enum: ["high", "medium", "low"],
            default: "high",
            "x-ui": {
              labelKey: "settings.minLevel.label",
              descriptionKey: "settings.minLevel.description",
              enumKeys: [
                "settings.minLevel.high",
                "settings.minLevel.medium",
                "settings.minLevel.low",
              ],
            },
          },
          threshold: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: 1,
            default: 0.5,
            "x-ui": {
              labelKey: "settings.threshold.label",
              descriptionKey: "settings.threshold.description",
            },
          },
          blockAction: {
            type: "string",
            enum: ["block", "delete"],
            default: "block",
            "x-ui": {
              labelKey: "settings.blockAction.label",
              enumKeys: [
                "settings.blockAction.block",
                "settings.blockAction.delete",
              ],
            },
          },
          maxFrames: {
            type: "integer",
            minimum: 1,
            maximum: 10,
            default: 5,
            "x-ui": {
              labelKey: "settings.maxFrames.label",
              descriptionKey: "settings.maxFrames.description",
            },
          },
          maxContentMiB: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            default: 20,
            "x-ui": {
              labelKey: "settings.maxContentMiB.label",
              descriptionKey: "settings.maxContentMiB.description",
              advanced: true,
            },
          },
          timeoutMs: {
            type: "integer",
            minimum: 1000,
            maximum: 180000,
            default: 60000,
            "x-ui": {
              labelKey: "settings.timeoutMs.label",
              descriptionKey: "settings.timeoutMs.description",
              advanced: true,
            },
          },
        },
        required: [
          "minLevel",
          "threshold",
          "blockAction",
          "maxFrames",
          "maxContentMiB",
          "timeoutMs",
        ],
        additionalProperties: false,
      },
      async createInstance({ config, services }) {
        return createRuntime(config, services);
      },
    },
  },
});
