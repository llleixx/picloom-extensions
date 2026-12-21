import type { ThemeContextOf, Upload } from "@picloom/theme-sdk";
import type theme from "./index";

export type Context = ThemeContextOf<typeof theme>;
export const palettes = ["phosphor", "amber", "cyber", "nord", "mono"] as const;
export type Palette = (typeof palettes)[number];
export type Output =
  | { kind: "echo"; text: string; at: string; user: string }
  | { kind: "boot" | "help" }
  | { kind: "message"; text: string; error?: boolean; login?: boolean }
  | { kind: "job"; id: string }
  | { kind: "ls"; rows: readonly Upload[] };

interface Session {
  transcript: (Output & { key: number })[];
  history: string[];
  palette: Palette;
  pendingAuthUser: string;
  startTime: Date;
  uploadIds: string[];
}
let session: Session | undefined;
export function stashSession(value: Session) {
  session = value;
}
export function takeSession() {
  const saved = session;
  session = undefined;
  return saved;
}

export const modes = ["auto", "light", "dark"] as const;
export type ChoiceKind = "profile" | "format" | "theme" | "mode" | "lang";
export interface Choice {
  value: string;
  label: string;
  detail?: string;
  disabled?: boolean;
}
export interface ArgOption {
  value: string;
  detail: string;
}
export const commands = {
  upload: ["Choose files", "选择文件", "u"],
  url: ["Fetch image URLs", "抓取图片链接", "fetch", "curl"],
  profile: ["Switch profile", "切换上传方案"],
  tags: ["Select, +add, -remove tags", "管理标签 (+添加 -移除)", "tag", "org"],
  collections: [
    "Select, +add, -remove collections",
    "管理集合 (+添加 -移除)",
    "collection",
    "col",
  ],
  format: ["Choose link format", "选择链接格式"],
  autocopy: ["Toggle automatic copy", "切换自动复制"],
  ls: ["List upload jobs", "列出上传任务", "jobs", "queue"],
  cp: ["Copy links", "复制链接", "copy"],
  cancel: ["Cancel upload job", "取消上传任务", "stop", "kill"],
  resume: ["Resume failed job", "继续失败任务", "retry"],
  dismiss: ["Remove failed/cancelled job", "移除失败或已取消任务", "rm"],
  theme: ["Change palette", "切换配色", "palette"],
  mode: ["Change appearance", "切换明暗模式"],
  lang: ["Change language", "切换语言"],
  login: ["Sign in", "登录", "ssh", "su"],
  logout: ["Sign out", "退出登录", "exit"],
  app: ["Open application", "打开管理后台", "admin"],
  cd: ["Change directory", "切换目录"],
  refresh: ["Refresh session", "刷新会话"],
  clear: ["Clear scrollback", "清空终端输出", "cls"],
  help: ["Command reference", "命令参考", "?"],
  neofetch: ["Session diagnostics", "会话诊断", "status"],
  whoami: ["Current user", "当前用户"],
  pwd: ["Working directory", "当前目录"],
  date: ["Local date and time", "本地日期与时间"],
} as const;
export type Command = keyof typeof commands;
export const commandNames = Object.keys(commands) as Command[];
export const quickCommands = [
  "upload",
  "url",
  "profile",
  "tags",
  "help",
] as const;
export const usage: Partial<Record<Command, string>> = {
  url: "[url …]",
  profile: "[name]",
  tags: "[+|- name… | ls | clear]",
  collections: "[+|- name… | ls | clear]",
  format: "[format]",
  autocopy: "[on|off]",
  cp: "[#n…|all]",
  cancel: "<#n…|all>",
  resume: "<#n…|all>",
  dismiss: "<#n…|all>",
  theme: "[palette]",
  mode: "[auto|light|dark]",
  lang: "[locale]",
  login: "[user]",
  cd: "[/app|~]",
};
export const unquote = (value: string) =>
  value
    .trim()
    .replace(/^(['"])(.*)\1$/, "$2")
    .trim();
export const quoteArg = (value: string) =>
  /[\s,]/.test(value) ? JSON.stringify(value) : value;
export function parseOrgOps(
  input: string,
): { op: "add" | "remove"; name: string }[] {
  const ops: { op: "add" | "remove"; name: string }[] = [];
  let mode: "add" | "remove" = "add";
  const re = /"([^"]*)"|'([^']*)'|([^\s,]+)/g;
  for (const m of input.matchAll(re)) {
    if (m[1] !== undefined || m[2] !== undefined) {
      const literal = (m[1] ?? m[2] ?? "").trim();
      if (literal) ops.push({ op: mode, name: literal });
      continue;
    }
    const tok = m[3]!;
    if (tok === "+" || /^add$/i.test(tok)) {
      mode = "add";
    } else if (tok === "-" || tok === "−" || /^(?:rm|remove|del)$/i.test(tok)) {
      mode = "remove";
    } else if (tok.startsWith("+") && tok.length > 1) {
      mode = "add";
      ops.push({ op: "add", name: unquote(tok.slice(1)) });
    } else if ((tok.startsWith("-") || tok.startsWith("−")) && tok.length > 1) {
      mode = "remove";
      ops.push({ op: "remove", name: unquote(tok.slice(1)) });
    } else {
      ops.push({ op: mode, name: tok });
    }
  }
  return ops.filter((item) => item.name.length > 0);
}
export const errorMessage = (e: unknown) =>
  (e instanceof Error && e.message ? e.message : String(e)) || "Error";
export function resolveCommand(name: string) {
  return commandNames.find(
    (key) =>
      key === name || commands[key].slice(2).some((alias) => alias === name),
  );
}
export function description(name: Command, locale: string) {
  return commands[name][locale.startsWith("zh") ? 1 : 0];
}
export const working = (item: Upload) =>
  ["queued", "uploading", "processing"].includes(item.status);
export type JobAction = "cancel" | "resume" | "dismiss" | "copy";
export const statusLabel = (item: Upload) =>
  item.status === "success" ? "OK" : item.status.toUpperCase();

const glyphs: Record<
  string,
  readonly [string, string, string, string, string]
> = {
  A: ["▄████▄", "██  ██", "██████", "██  ██", "██  ██"],
  B: ["█████▄", "██  ██", "█████▄", "██  ██", "█████▀"],
  C: ["▄█████", "██    ", "██    ", "██    ", "▀█████"],
  D: ["█████▄", "██  ██", "██  ██", "██  ██", "█████▀"],
  E: ["██████", "██    ", "█████ ", "██    ", "██████"],
  F: ["██████", "██    ", "█████ ", "██    ", "██    "],
  G: ["▄█████", "██    ", "██ ▄▄▄", "██  ██", "▀████▀"],
  H: ["██  ██", "██  ██", "██████", "██  ██", "██  ██"],
  I: ["██", "██", "██", "██", "██"],
  J: ["    ██", "    ██", "    ██", "██  ██", "▀████▀"],
  K: ["██  ▄█", "██▄█▀ ", "████  ", "██▀█▄ ", "██  ▀█"],
  L: ["██    ", "██    ", "██    ", "██    ", "██████"],
  M: ["██▄  ▄██", "███▄▄███", "██ ▀▀ ██", "██    ██", "██    ██"],
  N: ["██▄  ██", "███▄ ██", "██▀█▄██", "██ ▀███", "██  ▀██"],
  O: ["▄████▄", "██  ██", "██  ██", "██  ██", "▀████▀"],
  P: ["█████▄", "██  ██", "█████▀", "██    ", "██    "],
  Q: ["▄████▄", "██  ██", "██  ██", "██ ▄██", "▀███▀▄"],
  R: ["█████▄", "██  ██", "█████▀", "██▀█▄ ", "██  ██"],
  S: ["▄█████", "██    ", "▀████▄", "    ██", "█████▀"],
  T: ["██████", "  ██  ", "  ██  ", "  ██  ", "  ██  "],
  U: ["██  ██", "██  ██", "██  ██", "██  ██", "▀████▀"],
  V: ["██  ██", "██  ██", "██  ██", "▀█▄▄█▀", "  ██  "],
  W: ["██    ██", "██    ██", "██ ▄▄ ██", "███▀▀███", "██▀  ▀██"],
  X: ["██  ██", "▀█▄▄█▀", "  ██  ", "▄█▀▀█▄", "██  ██"],
  Y: ["██  ██", "▀█▄▄█▀", "  ██  ", "  ██  ", "  ██  "],
  Z: ["██████", "   ▄█▀", " ▄█▀  ", "█▀    ", "██████"],
  "0": ["▄████▄", "██ ▄██", "██▄▀██", "██▀ ██", "▀████▀"],
  "1": ["▄██ ", " ██ ", " ██ ", " ██ ", "████"],
  "2": ["▄████▄", "    ██", "▄████▀", "██    ", "██████"],
  "3": ["█████▄", "    ██", " ████▄", "    ██", "█████▀"],
  "4": ["██  ██", "██  ██", "██████", "    ██", "    ██"],
  "5": ["██████", "██    ", "█████▄", "    ██", "█████▀"],
  "6": ["▄█████", "██    ", "█████▄", "██  ██", "▀████▀"],
  "7": ["██████", "   ▄█▀", "  ██  ", "  ██  ", "  ██  "],
  "8": ["▄████▄", "██  ██", "▄████▄", "██  ██", "▀████▀"],
  "9": ["▄████▄", "██  ██", "▀█████", "    ██", "█████▀"],
  " ": ["  ", "  ", "  ", "  ", "  "],
  "-": ["    ", "    ", "████", "    ", "    "],
  _: ["     ", "     ", "     ", "     ", "█████"],
  ".": ["  ", "  ", "  ", "  ", "██"],
  ":": ["  ", "██", "  ", "██", "  "],
  "/": ["   ▄█", "  ▄█ ", " ▄█  ", "▄█   ", "█    "],
  "+": ["     ", "  █  ", "█████", "  █  ", "     "],
  "!": ["██", "██", "██", "  ", "██"],
};

export function renderAsciiBanner(text: string): string | null {
  const clean = text.trim().replace(/\s+/g, " ");
  if (!clean || clean.length > 18 || !/[a-z0-9]/i.test(clean)) return null;
  const upper = [...clean.toUpperCase()];
  if (upper.some((ch) => !glyphs[ch])) return null;
  return [0, 1, 2, 3, 4]
    .map((row) =>
      upper
        .map((ch) => glyphs[ch]![row])
        .join("  ")
        .replace(/\s+$/, ""),
    )
    .join("\n");
}

export function siteHost(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug) return slug.slice(0, 24);
  const sub =
    typeof location !== "undefined"
      ? location.hostname.split(".")[0]?.toLowerCase()
      : "";
  return sub && sub !== "localhost" && !/^\d+$/.test(sub) ? sub : "tty";
}
