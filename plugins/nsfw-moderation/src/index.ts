import { definePlugin } from "@picloom/plugin-sdk";
import { createRuntime } from "./runtime";

export default definePlugin({
  id: "picloom.nsfw-moderation",
  version: "2.0.1",
  kind: "processor",
  author: "Picloom",
  defaultLocale: "en-US",
  messages: {
    "en-US": {
      "package.name": "Local NSFW Moderation",
      "package.description":
        "Review images locally with a fast offline NSFW classifier after saving.",
      "settings.threshold.label": "Threshold",
      "settings.threshold.description":
        "Any sampled frame reaching this NSFW probability is a match. Not an accuracy guarantee.",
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
      "package.name": "本地 NSFW 审核",
      "package.description": "图片保存后使用轻量离线 NSFW 模型在本机审核。",
      "settings.threshold.label": "命中阈值",
      "settings.threshold.description":
        "任一抽样帧的 NSFW 分数达到阈值即命中；阈值不代表准确率。",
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
      configSchemaVersion: 2,
      configSchema: {
        type: "object",
        properties: {
          threshold: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: 1,
            default: 0.8,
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
            maximum: 120000,
            default: 30000,
            "x-ui": {
              labelKey: "settings.timeoutMs.label",
              descriptionKey: "settings.timeoutMs.description",
              advanced: true,
            },
          },
        },
        required: [
          "threshold",
          "blockAction",
          "maxFrames",
          "maxContentMiB",
          "timeoutMs",
        ],
        additionalProperties: false,
      },
      async migrateConfig({ from, config }) {
        if (from.configSchemaVersion === 1 || from.configSchemaVersion === 2) {
          const { categories: _removed, ...rest } = config;
          return rest;
        }
        throw new Error(
          `Unsupported config schema version: ${from.configSchemaVersion}`,
        );
      },
      async createInstance({ config, services }) {
        return createRuntime(config, services);
      },
    },
  },
});
