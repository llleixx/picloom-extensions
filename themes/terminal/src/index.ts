import { createApp } from "vue";
import { defineTheme } from "@picloom/theme-sdk";
import Page from "./Page.vue";
import { palettes } from "./shell";
import "./style.css";

export default defineTheme({
  id: "picloom.terminal",
  version: "1.0.1",
  apiVersion: 1,
  author: "Picloom",
  defaultLocale: "en-US",
  preview: "assets/preview.svg",
  pages: ["home"],
  styles: ["style.css"],
  configSchema: {
    type: "object",
    additionalProperties: false,
    required: ["palette", "scanlines", "bootBanner"],
    properties: {
      palette: {
        type: "string",
        enum: palettes,
        default: "mono",
        "x-ui": { labelKey: "palette", enumKeys: palettes },
      },
      scanlines: {
        type: "boolean",
        default: true,
        "x-ui": { labelKey: "scanlines" },
      },
      bootBanner: {
        type: "boolean",
        default: true,
        "x-ui": { labelKey: "bootBanner" },
      },
    },
  },
  messages: {
    "en-US": {
      "package.name": "Terminal",
      "package.description":
        "A full-screen upload shell with slash commands and interactive pickers.",
      palette: "Initial palette",
      phosphor: "Phosphor",
      amber: "Amber",
      cyber: "Cyber",
      nord: "Nord",
      mono: "Mono",
      scanlines: "CRT scanlines and glow",
      bootBanner: "Show startup diagnostics",
    },
    "zh-CN": {
      "package.name": "终端",
      "package.description": "使用斜杠命令与交互式选择器的全屏上传终端。",
      palette: "初始配色",
      phosphor: "磷光绿",
      amber: "琥珀黄",
      cyber: "霓虹",
      nord: "北境蓝",
      mono: "单色",
      scanlines: "CRT 扫描线与辉光",
      bootBanner: "显示启动诊断信息",
    },
  },
  mount(container, context) {
    const app = createApp(Page, { context });
    app.mount(container);
    return { dispose: () => app.unmount() };
  },
});
