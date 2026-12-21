<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from "vue";
import {
  extractClipboardUploads,
  formatBytes,
  isEditableElement,
  type OrganizationItem,
  type OrganizationKind,
  type Upload,
} from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
import BootBlock from "./BootBlock.vue";
import CommandLine from "./CommandLine.vue";
import ChoicePicker from "./ChoicePicker.vue";
import OrganizationPicker from "./OrganizationPicker.vue";
import JobBlock from "./JobBlock.vue";
import {
  commands,
  commandNames,
  description,
  errorMessage,
  modes,
  palettes,
  parseOrgOps,
  quoteArg,
  resolveCommand,
  unquote,
  usage,
  siteHost,
  statusLabel,
  stashSession,
  takeSession,
  working,
  type ArgOption,
  type Choice,
  type ChoiceKind,
  type Command,
  type Context,
  type JobAction,
  type Output,
  type Palette,
} from "./shell";

const props = defineProps<{ context: Context }>();
const { ctx, state, formatLink } = useTheme(props.context);
const zh = computed(() => state.value.locale.startsWith("zh"));
const tr = (en: string, cn: string) => (zh.value ? cn : en);
const user = computed(() => state.value.user?.name || "guest");
const host = computed(() => siteHost(state.value.site.name));
const profile = computed(() =>
  state.value.profiles.find(
    (p) => p.id === state.value.selectedProfileId && p.available,
  ),
);
const byId = computed(
  () =>
    new Map(
      state.value.uploads.map((item, i) => [item.id, { item, index: i + 1 }]),
    ),
);
const successes = computed(
  () => state.value.uploads.filter((item) => item.status === "success").length,
);
const busy = computed(
  () =>
    state.value.loading ||
    state.value.login.busy ||
    state.value.uploads.some(working),
);
const session = takeSession();
const palette = ref<Palette>(session?.palette ?? ctx.config.palette);
const preview = ref<Palette>();
const dragDepth = ref(0);
const prompt = ref<InstanceType<typeof CommandLine>>();
const buffer = ref<HTMLElement>();
const files = ref<HTMLInputElement>();
const urlInput = ref<HTMLTextAreaElement>();
const urlText = ref("");
const urlError = ref("");
const history = ref<string[]>(session?.history ?? []);
const authStep = ref<"username" | "password">();
const authField = ref<HTMLInputElement>();
const username = ref("");
const password = ref("");
const submitting = ref(false);
type Widget = ChoiceKind | "tags" | "collections" | "url";
const widget = ref<Widget>();
const startTime = session?.startTime ?? new Date();
const clock = (time: Date) =>
  time.toLocaleTimeString("en-GB", { hour12: false });
let sequence = session?.transcript.at(-1)?.key ?? 0;
const transcript = ref<(Output & { key: number })[]>(session?.transcript ?? []);
let follow = true;
function scrollEnd() {
  if (follow)
    nextTick(() => {
      if (follow && buffer.value)
        buffer.value.scrollTop = buffer.value.scrollHeight;
    });
}
function append(output: Output) {
  transcript.value.push({ ...output, key: ++sequence });
}
function echo(text: string) {
  follow = true;
  append({ kind: "echo", text, at: clock(new Date()), user: user.value });
}
function recordCommand(line: string, display = line) {
  echo(display);
  history.value.push(line);
}
function print(text: string, error = false, login = false) {
  append({ kind: "message", text, error, login });
}
if (session?.pendingAuthUser && state.value.user) {
  const name = state.value.user.name;
  print(
    tr(
      `Authenticated as ${name} · session active`,
      `已认证为 ${name} · 会话已激活`,
    ),
  );
} else if (!session && ctx.config.bootBanner) {
  echo("neofetch");
  append({ kind: "boot" });
}
watch(
  () => state.value.uploads.map((item) => item.id),
  (ids, old = session?.uploadIds ?? []) => {
    const current = new Set(ids);
    const seen = new Set(old);
    if (old.some((id) => !current.has(id)))
      transcript.value = transcript.value.filter(
        (block) => block.kind !== "job" || current.has(block.id),
      );
    for (const id of ids) if (!seen.has(id)) append({ kind: "job", id });
  },
  { immediate: true },
);
watch([() => transcript.value.length, () => state.value.uploads], scrollEnd, {
  flush: "post",
});
function clear() {
  const active = new Set(
    state.value.uploads.filter(working).map((item) => item.id),
  );
  transcript.value = transcript.value.filter(
    (block) => block.kind === "job" && active.has(block.id),
  );
}
function focusPrompt() {
  nextTick(() => {
    if (authStep.value) authField.value?.focus();
    else if (!widget.value) prompt.value?.focus();
  });
}
function closeWidget() {
  widget.value = undefined;
  preview.value = undefined;
  focusPrompt();
}
function openWidget(kind: Widget) {
  preview.value = undefined;
  widget.value = kind;
  if (kind === "url") {
    urlText.value = "";
    urlError.value = "";
    nextTick(() => urlInput.value?.focus());
  }
}
const choices = computed<Record<ChoiceKind, Choice[]>>(() => ({
  profile: state.value.profiles.map((p) => ({
    value: p.id,
    label: p.name,
    disabled: !p.available,
    detail: [
      formatBytes(p.maxUploadBytes),
      p.allowedMimeTypes.join(", "),
      !p.available && (p.reason || tr("Unavailable", "不可用")),
    ]
      .filter(Boolean)
      .join(" · "),
  })),
  format: state.value.copy.formats.map((value) => ({ value, label: value })),
  theme: palettes.map((value) => ({
    value,
    label: value,
    detail: {
      phosphor: tr("P1 emerald", "P1 磷光绿"),
      amber: tr("P3 amber", "P3 琥珀金"),
      cyber: tr("Cyan / magenta", "青色 / 品红"),
      nord: tr("Arctic frost", "北极霜蓝"),
      mono: tr("Monochrome", "黑白单色"),
    }[value],
  })),
  mode: modes.map((value) => ({ value, label: value })),
  lang: state.value.languages.map((lang) => ({
    value: lang.tag,
    label: lang.tag,
    detail: lang.name,
  })),
}));
const choiceKind = computed(() =>
  widget.value && widget.value in choices.value
    ? (widget.value as ChoiceKind)
    : undefined,
);
const current = computed(() => ({
  profile: state.value.selectedProfileId,
  format: state.value.copy.format,
  theme: palette.value,
  mode: state.value.mode,
  lang: state.value.locale,
}));
const orgNames = reactive({
  tags: new Map<string, string>(),
  collections: new Map<string, string>(),
});
const preloadedFor = ref("");
function rememberOrg(
  kind: OrganizationKind,
  items: readonly OrganizationItem[],
) {
  for (const item of items) orgNames[kind].set(item.id, item.name);
}
async function preloadOrg(kind: OrganizationKind) {
  const res = await ctx.organization.list(kind, { limit: 50, offset: 0 });
  rememberOrg(kind, res.items);
}
async function ensureOrgNames(kind: OrganizationKind, ids: readonly string[]) {
  if (ids.every((id) => orgNames[kind].has(id))) return;
  let offset = 0;
  while (ids.some((id) => !orgNames[kind].has(id))) {
    const res = await ctx.organization.list(kind, { limit: 50, offset });
    rememberOrg(kind, res.items);
    offset += res.items.length;
    if (!res.items.length || offset >= res.total) break;
  }
}
watch(
  [
    () => state.value.user?.name,
    () => state.value.organization.tagIds,
    () => state.value.organization.collectionIds,
  ],
  ([userName, tagIds, colIds]) => {
    if (!userName) {
      preloadedFor.value = "";
      return;
    }
    if (preloadedFor.value !== userName) {
      preloadedFor.value = userName;
      void preloadOrg("tags").catch(() => {});
      void preloadOrg("collections").catch(() => {});
    }
    if (tagIds.length) void ensureOrgNames("tags", tagIds).catch(() => {});
    if (colIds.length)
      void ensureOrgNames("collections", colIds).catch(() => {});
  },
  { immediate: true },
);
function orgArgOptions(kind: OrganizationKind): ArgOption[] {
  const selectedIds = new Set(
    kind === "tags"
      ? state.value.organization.tagIds
      : state.value.organization.collectionIds,
  );
  const selectedOpts: ArgOption[] = [];
  const availableOpts: ArgOption[] = [];
  for (const [id, name] of orgNames[kind]) {
    const token = quoteArg(name);
    if (selectedIds.has(id)) {
      selectedOpts.push({
        value: "- " + token,
        detail:
          kind === "tags"
            ? tr("Remove selected tag", "移除已选标签")
            : tr("Remove selected collection", "移除已选集合"),
      });
    } else if (availableOpts.length < 30) {
      availableOpts.push({
        value: "+ " + token,
        detail:
          kind === "tags"
            ? tr("Select existing tag", "选择已有标签")
            : tr("Select existing collection", "选择已有集合"),
      });
    }
  }
  return [
    {
      value: "+ ",
      detail:
        kind === "tags"
          ? tr("Add or create tag", "添加或新建标签")
          : tr("Add or create collection", "添加或新建集合"),
    },
    {
      value: "- ",
      detail:
        kind === "tags"
          ? tr("Remove selected tag", "移除已选标签")
          : tr("Remove selected collection", "移除已选集合"),
    },
    ...selectedOpts,
    ...availableOpts,
    {
      value: "ls",
      detail:
        kind === "tags"
          ? tr("List selected tags", "查看已选标签")
          : tr("List selected collections", "查看已选集合"),
    },
    {
      value: "clear",
      detail:
        kind === "tags"
          ? tr("Clear selected tags", "清空已选标签")
          : tr("Clear selected collections", "清空已选集合"),
    },
  ];
}
const args = computed<Partial<Record<Command, readonly ArgOption[]>>>(() => ({
  theme: choices.value.theme.map((c) => ({
    value: c.value,
    detail: c.detail || c.label,
  })),
  mode: [
    { value: "auto", detail: tr("Follow system", "跟随系统") },
    { value: "dark", detail: tr("Dark mode", "深色模式") },
    { value: "light", detail: tr("Light mode", "浅色模式") },
  ],
  lang: choices.value.lang.map((c) => ({
    value: c.value,
    detail: c.detail || c.label,
  })),
  format: state.value.copy.formats.map((f) => ({
    value: f,
    detail:
      state.value.copy.format === f
        ? tr("Current format", "当前格式")
        : tr("Link format", "链接格式"),
  })),
  profile: choices.value.profile
    .filter((c) => !c.disabled)
    .map((c) => ({ value: c.label, detail: c.detail || c.label })),
  tags: orgArgOptions("tags"),
  collections: orgArgOptions("collections"),
  autocopy: [
    { value: "on", detail: tr("Enable automatic copy", "开启自动复制") },
    { value: "off", detail: tr("Disable automatic copy", "关闭自动复制") },
  ],
  cp: [
    {
      value: "all",
      detail: tr("Copy all completed links", "复制全部已完成链接"),
    },
    ...state.value.uploads.flatMap((u, i) =>
      u.result ? [{ value: "#" + (i + 1), detail: u.name }] : [],
    ),
  ],
  cancel: [
    {
      value: "all",
      detail: tr("Cancel all active jobs", "取消全部进行中任务"),
    },
    ...state.value.uploads.flatMap((u, i) =>
      u.status === "queued" || u.status === "uploading"
        ? [{ value: "#" + (i + 1), detail: u.name }]
        : [],
    ),
  ],
  resume: [
    { value: "all", detail: tr("Resume all failed jobs", "续传全部失败任务") },
    ...state.value.uploads.flatMap((u, i) =>
      u.status === "failed" && u.resumable
        ? [{ value: "#" + (i + 1), detail: u.name }]
        : [],
    ),
  ],
  dismiss: [
    {
      value: "all",
      detail: tr("Remove failed/cancelled jobs", "移除全部失败或已取消任务"),
    },
    ...state.value.uploads.flatMap((u, i) =>
      u.status === "failed" || u.status === "cancelled"
        ? [{ value: "#" + (i + 1), detail: u.name }]
        : [],
    ),
  ],
  cd: [
    { value: "/app", detail: tr("Open admin dashboard", "打开管理后台") },
    { value: "~/uploads", detail: tr("Upload workspace", "上传工作目录") },
  ],
}));
function configure(kind: ChoiceKind, rawQuery: string) {
  const query = unquote(rawQuery);
  if (!query) return openWidget(kind);
  const match = choices.value[kind].find((c) =>
    [c.value, c.label].some((s) => s.toLowerCase() === query.toLowerCase()),
  );
  if (!match || match.disabled) {
    print(
      match?.detail || tr("Unknown option", "未知选项") + " · " + query,
      true,
    );
    return openWidget(kind);
  }
  switch (kind) {
    case "profile":
      ctx.selectProfile(match.value);
      break;
    case "format":
      ctx.links.setPreferences(match.value, state.value.copy.auto);
      break;
    case "theme":
      palette.value = match.value as Palette;
      break;
    case "mode":
      ctx.setMode(match.value as (typeof modes)[number]);
      break;
    case "lang":
      ctx.setLocale(match.value);
      break;
  }
  print(kind + " → " + match.label);
}
function canUpload() {
  if (profile.value) return true;
  const message = state.value.profiles.some((p) => p.available)
    ? tr(
        "Choose an upload profile with /profile.",
        "请使用 /profile 选择上传方案。",
      )
    : tr("No upload profile available.", "暂无可用上传方案。");
  print(message, true, !state.value.user);
  return false;
}
const httpUrl = /^https?:\/\/\S+$/i;
function addUrls(urls: string[]) {
  if (!urls.length || !urls.every((url) => httpUrl.test(url))) {
    const message = tr(
      "Enter an HTTP(S) URL for each image.",
      "每个图片链接均须以 HTTP 或 HTTPS 开头。",
    );
    if (widget.value === "url") urlError.value = message;
    else print(message, true);
    return;
  }
  if (canUpload()) {
    ctx.uploads.addUrls(urls);
    closeWidget();
  }
}
function submitUrls() {
  const text = urlText.value.trim();
  if (text) {
    recordCommand("/url " + text.replace(/\s+/g, " "));
    addUrls(text.split(/\s+/));
  }
}
function endAuth() {
  authStep.value = undefined;
  username.value = "";
  password.value = "";
  focusPrompt();
}
function cancelAuth() {
  echo("^C");
  endAuth();
}
async function submitAuth() {
  if (submitting.value) return;
  if (authStep.value === "username") {
    username.value = username.value.trim();
    if (!username.value) return;
    print("login as: " + username.value);
    authStep.value = "password";
    focusPrompt();
    return;
  }

  const secret = password.value;
  password.value = "";
  submitting.value = true;
  stashSession({
    transcript: [...transcript.value],
    history: [...history.value],
    palette: palette.value,
    pendingAuthUser: username.value,
    startTime,
    uploadIds: state.value.uploads.map((item) => item.id),
  });
  // The host reads return after login, then remounts the theme at that URL.
  const original = new URL(location.href);
  const hadReturn = original.searchParams.has("return");
  if (!hadReturn) {
    const url = new URL(original);
    url.searchParams.set("return", original.pathname + original.search);
    window.history.replaceState(null, "", url);
  }
  await ctx.login(username.value, secret);
  const snap = ctx.getSnapshot();
  if (!snap.user) {
    takeSession();
    if (!hadReturn) window.history.replaceState(null, "", original);
    const reason =
      snap.login.error || tr("Authentication unavailable", "认证服务不可用");
    print(tr("Permission denied: ", "权限被拒绝：") + reason, true, true);
    submitting.value = false;
    endAuth();
  }
}
async function manageOrganization(kind: OrganizationKind, rawArg: string) {
  if (!state.value.user) {
    print(
      tr("Sign in to organize uploads.", "登录后可管理标签与集合。"),
      false,
      true,
    );
    return;
  }
  const input = rawArg.trim();
  if (!input) {
    openWidget(kind);
    return;
  }
  const field = kind === "tags" ? "tagIds" : "collectionIds";
  const selected = [...state.value.organization[field]];
  const noun =
    kind === "tags" ? tr("tags", "个标签") : tr("collections", "个集合");

  if (/^(?:clear|none|--clear|-a)$/i.test(input)) {
    ctx.organization.select({ ...state.value.organization, [field]: [] });
    print(
      kind === "tags"
        ? tr("Cleared selected tags.", "已清空所选标签。")
        : tr("Cleared selected collections.", "已清空所选集合。"),
    );
    return;
  }

  if (/^(?:ls|list)$/i.test(input)) {
    if (!selected.length) {
      print(
        kind === "tags"
          ? tr("No tags selected.", "当前未选择标签。")
          : tr("No collections selected.", "当前未选择集合。"),
      );
      return;
    }
    await ensureOrgNames(kind, selected);
    const names = selected.map((id) => orgNames[kind].get(id) ?? id).join(", ");
    print(`${kind} (${selected.length}): ${names}`);
    return;
  }

  const ops = parseOrgOps(input);
  if (!ops.length) {
    print(`/${kind} <+|- name…>`, true);
    return;
  }

  let next = [...selected];
  const notes: string[] = [];
  let changed = false;

  for (const { op, name } of ops) {
    const lower = name.toLowerCase();
    if (op === "remove") {
      let targetId = next.find(
        (id) => orgNames[kind].get(id)?.toLowerCase() === lower,
      );
      if (!targetId) {
        const res = await ctx.organization.list(kind, { q: name, limit: 50 });
        rememberOrg(kind, res.items);
        targetId = res.items.find(
          (it) => next.includes(it.id) && it.name.toLowerCase() === lower,
        )?.id;
      }
      if (!targetId) {
        await ensureOrgNames(kind, next);
        targetId = next.find(
          (id) => orgNames[kind].get(id)?.toLowerCase() === lower,
        );
      }
      if (!targetId) {
        notes.push(tr(`not selected: ${name}`, `未选中：${name}`));
        continue;
      }
      next = next.filter((id) => id !== targetId);
      changed = true;
      notes.push("- " + (orgNames[kind].get(targetId) ?? name));
    } else {
      const cachedId = [...orgNames[kind].entries()].find(
        ([, v]) => v.toLowerCase() === lower,
      )?.[0];
      let item: OrganizationItem | undefined = cachedId
        ? { id: cachedId, name: orgNames[kind].get(cachedId)! }
        : undefined;
      if (!item) {
        const res = await ctx.organization.list(kind, { q: name, limit: 50 });
        rememberOrg(kind, res.items);
        item = res.items.find((it) => it.name.toLowerCase() === lower);
      }
      let created = false;
      if (!item) {
        if (next.length >= 100) {
          notes.push(
            tr(`limit reached (100): ${name}`, `已达上限 (100)：${name}`),
          );
          continue;
        }
        item = await ctx.organization.create(kind, name);
        rememberOrg(kind, [item]);
        created = true;
      }
      if (next.includes(item.id)) {
        notes.push(tr(`already selected: ${item.name}`, `已选：${item.name}`));
        continue;
      }
      if (next.length >= 100) {
        notes.push(
          tr(
            `limit reached (100): ${item.name}`,
            `已达上限 (100)：${item.name}`,
          ),
        );
        continue;
      }
      next.push(item.id);
      changed = true;
      notes.push(
        `+ ${item.name}${created ? tr(" (created)", "（已新建）") : ""}`,
      );
    }
  }

  if (changed) {
    ctx.organization.select({ ...state.value.organization, [field]: next });
  }
  print(
    `${notes.join(", ")} · ${next.length} ${noun}`,
    !changed && ops.every((o) => o.op === "remove"),
  );
}

async function manageJobs(
  action: "cancel" | "resume" | "dismiss",
  rawArg: string,
) {
  const tokens = rawArg
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((t) => t.replace(/^#/, "").toLowerCase());
  const eligible = (item: Upload) =>
    action === "cancel"
      ? item.status === "queued" || item.status === "uploading"
      : action === "resume"
        ? item.status === "failed" && Boolean(item.resumable)
        : item.status === "failed" || item.status === "cancelled";

  if (!tokens.length) {
    print(`/${action} <#n…|all>`, true);
    return;
  }
  if (tokens.includes("all")) {
    const list = state.value.uploads.filter(eligible);
    if (!list.length) {
      print(tr("No matching upload jobs.", "没有可执行该操作的上传任务。"));
      return;
    }
    for (const item of [...list]) await ctx.uploads[action](item.id);
    print(`${action} → ${list.length} ${tr("jobs", "项任务")}`);
    return;
  }
  if (tokens.some((t) => !/^\d+$/.test(t))) {
    print(`/${action} <#n…|all>`, true);
    return;
  }
  const targets: { num: string; item: Upload }[] = [];
  for (const num of [...new Set(tokens)]) {
    const item = state.value.uploads[Number(num) - 1];
    if (!item) {
      print(tr("No such job", "未找到任务") + " #" + num, true);
      return;
    }
    if (!eligible(item)) {
      print(
        tr(
          `Job #${num} cannot ${action} (${statusLabel(item)}).`,
          `任务 #${num} 当前状态为 ${statusLabel(item)}，无法执行 ${action}。`,
        ),
        true,
      );
      return;
    }
    targets.push({ num, item });
  }
  for (const { item } of targets) await ctx.uploads[action](item.id);
  print(
    targets.length === 1
      ? `${action} #${targets[0]!.num} · ${targets[0]!.item.name}`
      : `${action} → ${targets.map((t) => "#" + t.num).join(", ")}`,
  );
}

async function run(raw: string) {
  const line = raw.trim();
  if (!line || submitting.value) return;
  const [word = "", ...values] = line.replace(/^\//, "").split(/\s+/);
  const lowerWord = word.toLowerCase();
  const arg = values.join(" ");
  const cmd = resolveCommand(lowerWord);
  if (authStep.value) {
    if (cmd === "login" && !state.value.user && !arg) return focusPrompt();
    cancelAuth();
  }
  closeWidget();
  recordCommand(
    line,
    cmd === "login" && !state.value.user && !arg
      ? "ssh auth@" + host.value
      : line,
  );
  try {
    switch (cmd) {
      case "upload":
        if (canUpload()) files.value?.click();
        break;
      case "url":
        if (values.length) addUrls(values);
        else if (canUpload()) openWidget("url");
        break;
      case "tags":
      case "collections":
        await manageOrganization(cmd, arg);
        break;
      case "profile":
      case "format":
      case "theme":
      case "mode":
      case "lang":
        configure(cmd, arg);
        break;
      case "autocopy": {
        if (arg && arg !== "on" && arg !== "off") {
          print("/autocopy [on|off]", true);
          break;
        }
        const auto = arg ? arg === "on" : !state.value.copy.auto;
        ctx.links.setPreferences(state.value.copy.format, auto);
        print("autocopy → " + (auto ? "on" : "off"));
        break;
      }
      case "ls":
        append({ kind: "ls", rows: [...state.value.uploads] });
        break;
      case "cp": {
        const jobTokens = arg
          .trim()
          .split(/[\s,]+/)
          .filter(Boolean)
          .map((t) => t.replace(/^#/, "").toLowerCase());
        if (!jobTokens.length || jobTokens.includes("all")) {
          if (!successes.value) {
            print(tr("No completed links.", "暂无已完成的链接。"));
            break;
          }
          await ctx.links.copyAll();
        } else {
          const urls: string[] = [];
          let missing = "";
          for (const num of jobTokens) {
            const result =
              /^\d+$/.test(num) && state.value.uploads[Number(num) - 1]?.result;
            if (!result) {
              missing = num;
              break;
            }
            urls.push(formatLink(result.url));
          }
          if (missing) {
            print(
              tr("No link for job", "任务没有可复制的链接") + " #" + missing,
              true,
            );
            break;
          }
          if (urls.length === 1) {
            const first =
              state.value.uploads[Number(jobTokens[0]) - 1]!.result!;
            await ctx.links.copy(first.url);
          } else {
            await navigator.clipboard.writeText(urls.join("\n"));
            print(
              tr(
                `Copied ${urls.length} links.`,
                `已复制 ${urls.length} 条链接。`,
              ),
            );
          }
        }
        break;
      }
      case "cancel":
      case "resume":
      case "dismiss":
        await manageJobs(cmd, arg);
        break;
      case "login":
        if (state.value.user) {
          const name = state.value.user.name;
          print(
            tr(
              `Already signed in as ${name} · run /app to open dashboard`,
              `已登录为 ${name} · 输入 /app 打开管理后台`,
            ),
          );
        } else {
          const candidate = (
            lowerWord === "ssh" && arg.includes("@") ? arg.split("@")[0]! : arg
          ).trim();
          if (candidate) {
            username.value = candidate;
            print("login as: " + candidate);
            authStep.value = "password";
          } else {
            authStep.value = "username";
          }
          focusPrompt();
        }
        break;
      case "logout":
        if (!state.value.user) {
          print(tr("Not signed in.", "当前未登录。"));
        } else {
          const name = state.value.user.name;
          await ctx.logout();
          if (!ctx.getSnapshot().user) {
            print(
              tr(
                `Connection to ${name}@${host.value} closed.`,
                `已断开 ${name}@${host.value} 会话。`,
              ),
            );
          }
        }
        break;
      case "app":
        ctx.navigate(cmd);
        break;
      case "cd": {
        const dest = unquote(arg);
        if (dest === "/app" || dest === "app") ctx.navigate("app");
        else if (!dest || dest === "~" || dest === "~/uploads" || dest === ".")
          print("~/uploads");
        else
          print(
            tr("No such directory: ", "目录不存在：") +
              dest +
              "  (cd /app | cd ~/uploads)",
            true,
          );
        break;
      }
      case "refresh":
        await ctx.refresh();
        print(tr("Session refreshed.", "会话已刷新。"));
        break;
      case "clear":
        clear();
        break;
      case "help":
      case "neofetch":
        append({ kind: cmd === "help" ? "help" : "boot" });
        break;
      case "whoami":
        print(user.value);
        break;
      case "pwd":
        print("~/uploads");
        break;
      case "date":
        print(new Date().toLocaleString(state.value.locale));
        break;
      case undefined: {
        const urls = line.split(/\s+/);
        if (urls.every((url) => httpUrl.test(url))) addUrls(urls);
        else
          print(
            tr("Command not found", "未找到命令") + " · " + word + "  (/help)",
            true,
          );
        break;
      }
    }
  } catch (e) {
    print(errorMessage(e), true);
  }
}
async function act(action: JobAction, item: Upload) {
  echo(
    (action === "copy" ? "/cp" : action) +
      " #" +
      (byId.value.get(item.id)?.index ?? "—") +
      " · " +
      item.name,
  );
  try {
    if (action === "copy" && item.result) await ctx.links.copy(item.result.url);
    else if (action !== "copy") await ctx.uploads[action](item.id);
  } catch (e) {
    print(errorMessage(e), true);
  }
  focusPrompt();
}
function addFiles(list: File[], source: string) {
  if (!list.length) return;
  echo(source + " · " + list.map((f) => f.name).join(", "));
  if (canUpload()) ctx.uploads.add(list);
}
function chooseFiles(e: Event) {
  const field = e.target as HTMLInputElement;
  addFiles(Array.from(field.files || []), "/upload");
  field.value = "";
}
function paste(e: ClipboardEvent) {
  if (authStep.value || e.defaultPrevented) return;
  const { files, urls } = extractClipboardUploads(e.clipboardData);
  if (files.length) addFiles(files, "paste");
  else if (urls.length && !isEditableElement(e.target)) {
    recordCommand("/url " + urls.join(" "));
    addUrls(urls);
  } else return;
  e.preventDefault();
}
function fileDrag(e: DragEvent) {
  if (!e.dataTransfer?.types.includes("Files")) return false;
  e.preventDefault();
  return true;
}
function resetDrag() {
  dragDepth.value = 0;
}
function drop(e: DragEvent) {
  resetDrag();
  if (fileDrag(e)) addFiles(Array.from(e.dataTransfer!.files), "drop");
}
function shortcuts(e: KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented) return;
  if (authStep.value) {
    if (e.key === "Escape" || (e.ctrlKey && e.key.toLowerCase() === "c")) {
      e.preventDefault();
      if (!submitting.value) cancelAuth();
    }
    return;
  }
  if (e.key === "Escape" && widget.value) closeWidget();
  else if (e.ctrlKey && e.key.toLowerCase() === "l") void run("/clear");
  else if (e.ctrlKey && e.key.toLowerCase() === "c") {
    if (window.getSelection()?.toString()) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      if (e.target.selectionStart !== e.target.selectionEnd) return;
    }
    echo("^C");
    closeWidget();
    prompt.value?.reset();
  } else return;
  e.preventDefault();
}
function clickBuffer(event: MouseEvent) {
  if (
    window.getSelection()?.toString() ||
    (event.target as Element).closest("a,button,input,textarea")
  )
    return;
  closeWidget();
}
watch(
  () => state.value.user,
  (user) => {
    if (!user && (widget.value === "tags" || widget.value === "collections"))
      closeWidget();
  },
);
const events = new AbortController();
onMounted(() => {
  if (session) scrollEnd();
  focusPrompt();
  const options = { signal: events.signal };
  window.addEventListener("keydown", shortcuts, options);
  window.addEventListener("paste", paste, options);
  window.addEventListener(
    "dragenter",
    (e) => {
      if (fileDrag(e)) dragDepth.value++;
    },
    options,
  );
  window.addEventListener("dragover", fileDrag, options);
  window.addEventListener(
    "dragleave",
    (e) => {
      if (fileDrag(e)) dragDepth.value = Math.max(0, dragDepth.value - 1);
    },
    options,
  );
  window.addEventListener("drop", drop, options);
  window.addEventListener("blur", resetDrag, options);
  window.addEventListener("dragend", resetDrag, options);
});
onUnmounted(() => events.abort());
</script>

<template>
  <div
    class="terminal"
    :lang="state.locale"
    :data-palette="preview || palette"
    :data-dark="state.dark"
    :class="{ crt: ctx.config.scanlines }"
  >
    <header class="titlebar">
      <div class="window-dots" aria-hidden="true"><i /><i /><i /></div>
      <a class="tty" href="/" @click.prevent="ctx.navigate('home')"
        >{{ host }}@tty0<span>: ~/uploads</span></a
      >
      <span class="online" role="status"
        >[<i />{{ busy ? "BUSY" : "ONLINE" }}]</span
      >
      <nav :aria-label="tr('Session controls', '会话控制')">
        <button type="button" @click="run('/theme')">
          [<span class="nav-k">palette: </span><b>{{ preview || palette }}</b
          >]
        </button>
        <button type="button" @click="run('/mode')">
          [<span class="nav-k">mode: </span><b>{{ state.mode }}</b
          >]
        </button>
        <button type="button" @click="run('/lang')">
          [<span class="nav-k">lang: </span><b>{{ state.locale }}</b
          >]
        </button>
        <button
          type="button"
          class="connect"
          @click="run(state.user ? '/app' : '/login')"
        >
          {{ state.user ? "[cd /app →]" : "[ssh → login]" }}
        </button>
        <button
          v-if="state.user"
          type="button"
          :disabled="state.login.busy"
          @click="run('/logout')"
        >
          [logout]
        </button>
      </nav>
    </header>

    <main
      ref="buffer"
      class="scrollback"
      :aria-label="tr('Terminal scrollback', '终端回滚缓冲区')"
      @click="clickBuffer"
      @scroll="
        buffer &&
        (follow =
          buffer.scrollHeight - buffer.clientHeight - buffer.scrollTop < 24)
      "
    >
      <div class="stream">
        <div class="session-rule">
          <b>TTY 0</b
          ><span
            >{{ tr("Session opened", "会话开始") }} {{ clock(startTime) }}</span
          ><i />
        </div>
        <template v-for="block in transcript" :key="block.key">
          <div v-if="block.kind === 'echo'" class="echo">
            <span class="echo-user">{{ block.user }}@{{ host }}</span
            ><strong>❯</strong><b>{{ block.text }}</b
            ><time>{{ block.at }}</time>
          </div>
          <BootBlock
            v-else-if="block.kind === 'boot'"
            :state="state"
            :profile="profile"
            @run="run"
          />
          <div
            v-else-if="block.kind === 'message'"
            class="output"
            :class="{ error: block.error }"
          >
            <span aria-hidden="true">↳ </span>{{ block.text }}
            <button v-if="block.login" type="button" @click="run('/login')">
              [/login]
            </button>
          </div>
          <template v-else-if="block.kind === 'job'"
            ><JobBlock
              v-if="byId.has(block.id)"
              :item="byId.get(block.id)!.item"
              :index="byId.get(block.id)!.index"
              :format-link="formatLink"
              @action="act"
          /></template>
          <div v-else-if="block.kind === 'help'" class="reference">
            <div class="output-title">
              {{ tr("Command reference", "命令参考") }}
            </div>
            <div v-for="cmd in commandNames" :key="cmd" class="help-row">
              <button type="button" @click="run('/' + cmd)">/{{ cmd }}</button
              ><span>{{ usage[cmd] }}</span>
              <small
                >{{ description(cmd, state.locale) }}
                <i>{{ commands[cmd].slice(2).join(" · ") }}</i></small
              >
            </div>
          </div>
          <div v-else-if="block.kind === 'ls'" class="listing">
            <div class="output-title">
              ls · {{ block.rows.length }} {{ tr("jobs", "项任务") }}
            </div>
            <table v-if="block.rows.length" class="ls-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>STATUS</th>
                  <th>NAME</th>
                  <th>SIZE</th>
                  <th>URL</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(item, i) in block.rows"
                  :key="item.id"
                  class="ls-row"
                >
                  <td>#{{ i + 1 }}</td>
                  <td class="badge">[{{ statusLabel(item) }}]</td>
                  <td>{{ item.name }}</td>
                  <td>{{ formatBytes(item.size) }}</td>
                  <td>
                    <a
                      v-if="item.result"
                      :href="item.result.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      >{{ item.result.url }}</a
                    >
                    <button
                      type="button"
                      v-if="item.result"
                      @click="act('copy', item)"
                    >
                      [copy]
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <p v-if="state.error" class="error" role="alert">
          {{ state.error }}
          <button type="button" @click="run('/refresh')">[/refresh]</button>
        </p>
      </div>
    </main>

    <div class="console-base">
      <ChoicePicker
        v-if="choiceKind"
        :key="choiceKind"
        :title="choiceKind"
        :choices="choices[choiceKind]"
        :current="current[choiceKind]"
        :zh="zh"
        @choose="run('/' + choiceKind + ' ' + $event)"
        @preview="
          (value) => {
            if (choiceKind === 'theme') preview = value as Palette;
          }
        "
        @close="closeWidget"
      />
      <OrganizationPicker
        v-if="(widget === 'tags' || widget === 'collections') && state.user"
        :key="widget"
        :ctx="ctx"
        :state="state"
        :kind="widget"
        @switch="run('/' + $event)"
        @echo="echo"
        @remember="rememberOrg"
        @close="closeWidget"
      />
      <form
        v-if="widget === 'url'"
        class="widget url-box"
        @submit.prevent="submitUrls"
      >
        <div class="widget-heading">
          <b>/url</b><span>{{ tr("Fetch images", "抓取图片") }}</span
          ><button type="button" @click="closeWidget">[Esc ×]</button>
        </div>
        <label
          >{{
            tr(
              "Image URLs, separated by spaces or new lines",
              "输入图片链接，以空格或换行分隔",
            )
          }}
          <textarea
            ref="urlInput"
            v-model="urlText"
            rows="3"
            placeholder="https://cdn.example.com/shot.png"
            @input="urlError = ''"
            @keydown.ctrl.enter.prevent="submitUrls"
          />
        </label>
        <p v-if="urlError" class="error" role="alert">{{ urlError }}</p>
        <button type="submit" class="primary" :disabled="!urlText.trim()">
          {{ tr("Fetch URLs", "抓取链接") }} ↵
        </button>
      </form>
      <div v-if="state.notice" class="notice" role="status">
        {{ state.notice }}
      </div>
      <form v-if="authStep" class="command-dock" @submit.prevent="submitAuth">
        <div class="prompt-line">
          <label for="tt-auth">{{
            authStep === "username"
              ? "login as:"
              : username + "@" + host + "'s password:"
          }}</label>
          <div class="command-field">
            <input
              v-if="authStep === 'username'"
              id="tt-auth"
              ref="authField"
              v-model="username"
              type="text"
              name="username"
              autocomplete="username"
              autocapitalize="off"
              :spellcheck="false"
              required
            />
            <template v-else>
              <input type="hidden" name="username" :value="username" />
              <input
                id="tt-auth"
                ref="authField"
                v-model="password"
                type="password"
                name="password"
                autocomplete="current-password"
                :disabled="submitting"
                required
              />
            </template>
          </div>
        </div>
        <div class="keycaps">
          <button type="submit" :disabled="submitting">
            [↵ {{ tr("Enter", "确认") }}]
          </button>
          <button type="button" :disabled="submitting" @click="cancelAuth">
            [Esc {{ tr("cancel", "取消") }}]
          </button>
        </div>
      </form>
      <CommandLine
        v-else
        ref="prompt"
        :user="user"
        :host="host"
        :locale="state.locale"
        :history="history"
        :args="args"
        @focus="
          widget = undefined;
          preview = undefined;
        "
        @run="run"
      />
    </div>
    <footer class="statusbar">
      <b class="status-mode"
        ><span aria-hidden="true">❯_</span>
        {{ authStep ? "AUTH" : widget ? "PICKER" : "REPL" }}</b
      >
      <button type="button" @click="run('/profile')">
        ϟ
        {{
          profile
            ? profile.name + " · ≤" + formatBytes(profile.maxUploadBytes)
            : tr("⚠ No Profile", "⚠ 无上传方案")
        }}
      </button>
      <button type="button" v-if="state.user" @click="run('/tags')">
        # {{ state.organization.tagIds.length }} {{ tr("tags", "标签") }} ·
        {{ state.organization.collectionIds.length }} {{ tr("col", "集合") }}
      </button>
      <button type="button" @click="run('/format')">
        ⎘ {{ state.copy.format }}</button
      ><button type="button" @click="run('/autocopy')">
        auto:{{ state.copy.auto ? "on" : "off" }}
      </button>
      <button type="button" @click="run('/ls')">
        ↑ {{ successes }}/{{ state.uploads.length }} ok
      </button>
      <span class="status-hint">{{
        authStep
          ? "ssh auth@" + host
          : tr(
              "Type / for commands · Tab complete · Drop/Paste anywhere",
              "输入 / 查看命令 · Tab 补全 · 全屏拖放或粘贴",
            )
      }}</span>
    </footer>
    <input
      ref="files"
      type="file"
      accept="image/*"
      multiple
      hidden
      @change="chooseFiles"
    />
    <div v-if="dragDepth" class="drop-overlay">
      <pre>╔══ {{ tr("DROP FILES TO UPLOAD", "松开文件即可上传") }} ══╗</pre>
      <strong>↓</strong>
    </div>
  </div>
</template>
