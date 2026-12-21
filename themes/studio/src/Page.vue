<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  Aperture,
  ArrowUpFromLine,
  Check,
  CircleUserRound,
  Download,
  FolderOpen,
  Globe2,
  Layers2,
  Link2,
  LoaderCircle,
  LogOut,
  Settings2,
  SunMoon,
  Upload,
  X,
} from "lucide-vue-next";
import {
  extractClipboardUploads,
  isEditableElement,
  type ThemeContextOf,
} from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
import type theme from "./index";
import {
  dataUrl,
  exportFile,
  formats,
  type ExportScope,
  type MiniPaintWindow,
} from "./miniPaint";
import { takeStashedProject } from "./session";
import LoginDialog from "./LoginDialog.vue";
import QueueDrawer from "./QueueDrawer.vue";
import UploadSettings from "./UploadSettings.vue";

const props = defineProps<{ context: ThemeContextOf<typeof theme> }>();
const { state, ctx, t } = useTheme(props.context);
const editorLanguage = computed(() =>
  state.value.locale.startsWith("zh") ? "zh" : "en",
);
const iframeSrc =
  ctx.asset("assets/minipaint/index.html") + "?lang=" + editorLanguage.value;
const frame = ref<HTMLIFrameElement>();
const brandEl = ref<HTMLElement>();
const dockEl = ref<HTMLElement>();
const merged = ref(false);
const editor = shallowRef<MiniPaintWindow>();
const lifetime = new AbortController();
const openInput = ref<HTMLInputElement>();
const rawInput = ref<HTMLInputElement>();
const modal = ref<"queue" | "login">();
const error = ref("");
const profile = computed(() =>
  state.value.profiles.find(
    (p) => p.id === state.value.selectedProfileId && p.available,
  ),
);
const working = computed(() =>
  state.value.uploads.some((item) =>
    ["queued", "uploading", "processing"].includes(item.status),
  ),
);
const availableFormats = computed(() =>
  formats.filter(({ mime }) => {
    const allowed = profile.value?.allowedMimeTypes;
    return !allowed || allowed.includes("image/*") || allowed.includes(mime);
  }),
);
const mime = ref<string>(formats[0].mime);
watch(
  availableFormats,
  (choices) => {
    if (!choices.some((choice) => choice.mime === mime.value))
      mime.value = choices[0]?.mime ?? "";
  },
  { immediate: true },
);
const scope = ref<ExportScope>("allLayers");
const exporting = ref(false);

function syncLayout() {
  const win = editor.value;
  if (!win) {
    merged.value = false;
    return;
  }
  const doc = win.document;
  const items = Array.from(
    doc.querySelectorAll<HTMLElement>(".main_menu > ul.menu_bar > li"),
  );
  const menuWidth = items.reduce((sum, item) => sum + item.offsetWidth, 0);
  const brandWidth = Math.ceil(brandEl.value?.offsetWidth ?? 0);
  const dockWidth = Math.ceil(dockEl.value?.offsetWidth ?? 0);
  const fits =
    window.innerWidth > 700 &&
    menuWidth > 0 &&
    brandWidth + menuWidth + dockWidth + 28 <= window.innerWidth;
  merged.value = fits;
  doc.documentElement.style.setProperty(
    "--pl-brand-w",
    fits ? `${brandWidth + 6}px` : "6px",
  );
}

function syncAppearance(win: MiniPaintWindow) {
  win.FileOpen.Base_gui.change_theme(state.value.dark ? "dark" : "light");
}
function syncLanguage(win: MiniPaintWindow) {
  win.FileOpen.Base_gui.Tools_translate.translate(editorLanguage.value);
  nextTick(syncLayout);
}
watch(
  () => state.value.dark,
  () => {
    if (editor.value) syncAppearance(editor.value);
  },
);
watch(editorLanguage, () => {
  if (editor.value) syncLanguage(editor.value);
});
watch(
  [
    () => state.value.user?.name,
    () => state.value.uploads.length,
    () => state.value.site.name,
  ],
  () => {
    nextTick(syncLayout);
  },
);

async function frameLoaded() {
  editor.value = undefined;
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (lifetime.signal.aborted) return;
  const win = frame.value?.contentWindow as MiniPaintWindow | null;
  try {
    if (!win?.Layers || !win.FileOpen || !win.FileSave || !win.AppConfig)
      throw new Error();
    const project = takeStashedProject();
    if (project) {
      await win.FileOpen.load_json(project.json);
      win.FileOpen.SAVE_NAME = project.saveName;
    }
    win.AppConfig.TRANSPARENCY =
      project?.transparency ?? ctx.config.defaultTransparency;
    win.FileOpen.Base_gui.render_canvas_background("canvas_minipaint");
    syncAppearance(win);
    syncLanguage(win);
    win.addEventListener("pointerdown", closePanel, {
      signal: lifetime.signal,
    });
    editor.value = win;
    await nextTick();
    syncLayout();
  } catch {
    error.value = t("editorError");
  }
}

type Panel = "url" | "settings" | "lang" | "mode";
const panel = ref<Panel>();
const popup = ref<HTMLElement>();
const panelStyle = ref({ left: "8px", top: "30px" });
let trigger: HTMLElement | undefined;
function positionPanel() {
  if (!trigger || !popup.value) return;
  const box = trigger.getBoundingClientRect();
  const left = Math.max(
    8,
    Math.min(box.left, innerWidth - popup.value.offsetWidth - 8),
  );
  const flush = panel.value === "lang" || panel.value === "mode";
  panelStyle.value = {
    left: left + "px",
    top: (flush ? box.bottom : box.bottom + 2) + "px",
  };
}
function closePanel() {
  panel.value = undefined;
  remoteRequest?.abort();
}
async function togglePanel(which: Panel, event: MouseEvent) {
  const wasOpen = panel.value === which;
  closePanel();
  if (wasOpen) return;
  trigger = event.currentTarget as HTMLElement;
  panel.value = which;
  urlError.value = undefined;
  await nextTick();
  positionPanel();
  popup.value
    ?.querySelector<HTMLElement>("textarea, select, button")
    ?.focus({ preventScroll: true });
}
function showModal(which: "queue" | "login") {
  closePanel();
  modal.value = which;
}
function canUpload() {
  if (profile.value) return true;
  if (state.value.user) error.value = t("guestHint");
  else showModal("login");
  return false;
}
function upload(files: File[]) {
  if (!canUpload()) return;
  ctx.uploads.add(files);
  showModal("queue");
}
async function choose(event: Event, raw: boolean) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (!files.length) return;
  if (raw) upload(files);
  else await editor.value?.FileOpen.open_handler({ target: { files } });
}
async function save(destination: "upload" | "download") {
  if (destination === "upload" && !canUpload()) return;
  const format = availableFormats.value.find(
    (choice) => choice.mime === mime.value,
  );
  if (!format) {
    error.value = t("unsupported");
    return;
  }
  if (!editor.value || exporting.value) return;
  exporting.value = true;
  try {
    const file = await exportFile(editor.value, format, scope.value);
    if (lifetime.signal.aborted) return;
    if (destination === "upload") {
      if (!availableFormats.value.includes(format))
        error.value = t("unsupported");
      else upload([file]);
    } else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  } catch {
    error.value = t("exportError");
  } finally {
    exporting.value = false;
  }
}

const urlText = ref("");
const urlError = ref<"invalidUrls" | "oneUrl" | "cors" | "decodeError">();
let remoteRequest: AbortController | undefined;
const fetching = ref(false);
function parseUrls() {
  const urls = urlText.value.trim().split(/\s+/);
  if (urls.every((url) => /^https?:\/\//i.test(url) && URL.canParse(url)))
    return urls;
  urlError.value = "invalidUrls";
}
async function loadUrl() {
  const urls = parseUrls();
  if (!urls) return;
  if (urls.length !== 1) {
    urlError.value = "oneUrl";
    return;
  }
  const request = new AbortController();
  remoteRequest = request;
  fetching.value = true;
  urlError.value = undefined;
  let failure: "cors" | "decodeError" = "cors";
  try {
    const response = await fetch(urls[0]!, {
      credentials: "omit",
      signal: request.signal,
    });
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    failure = "decodeError";
    const url = await dataUrl(blob);
    const image = new Image();
    image.src = url;
    await image.decode();
    if (request.signal.aborted) return;
    editor.value!.FileOpen.file_open_data_url_handler(url);
    urlText.value = "";
    closePanel();
  } catch {
    if (!request.signal.aborted) urlError.value = failure;
  } finally {
    if (remoteRequest === request) {
      remoteRequest = undefined;
      fetching.value = false;
    }
  }
}
function sendUrls(urls: string[]) {
  if (!canUpload()) return;
  ctx.uploads.addUrls(urls);
  urlText.value = "";
  showModal("queue");
}
function uploadUrls() {
  const urls = parseUrls();
  if (urls) sendUrls(urls);
}

function ignoreTransfer(event: Event) {
  return (
    modal.value ||
    isEditableElement(event.target) ||
    (event.target instanceof Element && event.target.closest("dialog"))
  );
}
async function paste(event: ClipboardEvent) {
  if (ignoreTransfer(event)) return;
  const { files, urls } = extractClipboardUploads(event.clipboardData);
  if (files.length) {
    event.preventDefault();
    if (
      files.length === 1 &&
      ctx.config.editOnPaste &&
      files[0]!.type.startsWith("image/")
    ) {
      try {
        const url = await dataUrl(files[0]!);
        if (!lifetime.signal.aborted)
          editor.value?.FileOpen.file_open_data_url_handler(url);
      } catch {
        error.value = t("decodeError");
      }
    } else upload(files);
  } else if (
    urls.length &&
    urls.length ===
      event.clipboardData?.getData("text/plain").trim().split(/\s+/).length
  ) {
    event.preventDefault();
    sendUrls(urls);
  }
}
function drop(event: DragEvent) {
  if (ignoreTransfer(event) || !event.dataTransfer?.files.length) return;
  event.preventDefault();
  const files = Array.from(event.dataTransfer.files);
  if (files.length === 1)
    void editor.value?.FileOpen.open_handler({ target: { files } });
  else upload(files);
}

onMounted(() => {
  const { signal } = lifetime;
  window.addEventListener("paste", paste, { signal });
  window.addEventListener(
    "dragover",
    (event) => {
      if (!ignoreTransfer(event) && event.dataTransfer?.types.includes("Files"))
        event.preventDefault();
    },
    { signal },
  );
  window.addEventListener("drop", drop, { signal });
  window.addEventListener(
    "resize",
    () => {
      syncLayout();
      positionPanel();
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && panel.value) {
        closePanel();
        trigger?.focus();
      }
    },
    { signal },
  );
  window.addEventListener(
    "pointerdown",
    (event) => {
      const target = event.target as Node;
      if (!popup.value?.contains(target) && !trigger?.contains(target))
        closePanel();
    },
    { signal },
  );
});
onBeforeUnmount(() => {
  lifetime.abort();
  remoteRequest?.abort();
});
</script>

<template>
  <div
    class="studio"
    :class="{ 'st-dark': state.dark, 'st-merged': merged }"
    :lang="state.locale"
  >
    <header class="st-bar">
      <a
        ref="brandEl"
        class="st-brand"
        href="/"
        :title="state.site.name"
        @click.prevent="ctx.navigate('home')"
      >
        <img v-if="state.site.logoUrl" :src="state.site.logoUrl" alt="" />
        <span v-else class="st-mark"><Aperture :size="14" /></span>
        <strong>{{ state.site.name }}</strong>
      </a>
      <div ref="dockEl" class="st-dock">
        <div class="st-file-actions">
          <button
            type="button"
            :aria-label="t('open')"
            :title="t('open')"
            :disabled="!editor"
            @click="openInput?.click()"
          >
            <FolderOpen /><span>{{ t("open") }}</span>
          </button>
          <button
            type="button"
            :aria-label="t('url')"
            :title="t('url')"
            :aria-expanded="panel === 'url'"
            @click="togglePanel('url', $event)"
          >
            <Link2 /><span>{{ t("url") }}</span>
          </button>
          <button
            type="button"
            :aria-label="t('raw')"
            :title="t('raw')"
            @click="canUpload() && rawInput?.click()"
          >
            <ArrowUpFromLine /><span>{{ t("raw") }}</span>
          </button>
        </div>
        <nav class="st-tools" :aria-label="t('navigation')">
          <button
            type="button"
            :aria-label="t('settings')"
            :title="t('settings')"
            :aria-expanded="panel === 'settings'"
            @click="togglePanel('settings', $event)"
          >
            <Settings2 />
          </button>
          <button
            type="button"
            :aria-label="t('queue')"
            :title="t('queue')"
            @click="showModal('queue')"
          >
            <LoaderCircle v-if="working" class="st-spin" /><Layers2 v-else />
            <small v-if="state.uploads.length" class="st-badge">{{
              state.uploads.length
            }}</small>
          </button>
          <button
            v-if="state.locales.length > 1"
            type="button"
            :aria-label="t('language')"
            :title="t('language')"
            :aria-expanded="panel === 'lang'"
            @click="togglePanel('lang', $event)"
          >
            <Globe2 />
          </button>
          <button
            type="button"
            :aria-label="t('appearance')"
            :title="t('appearance')"
            :aria-expanded="panel === 'mode'"
            @click="togglePanel('mode', $event)"
          >
            <SunMoon />
          </button>
          <template v-if="state.user">
            <button
              type="button"
              :aria-label="t('app') + ' · ' + state.user.name"
              :title="t('app') + ' · ' + state.user.name"
              @click="ctx.navigate('app')"
            >
              <CircleUserRound /><span
                >{{ t("app") }} · {{ state.user.name }}</span
              >
            </button>
            <button
              type="button"
              :aria-label="t('logout')"
              :title="t('logout')"
              :disabled="state.login.busy"
              @click="ctx.logout()"
            >
              <LogOut />
            </button>
          </template>
          <button
            v-else
            type="button"
            :aria-label="t('login')"
            :title="t('login')"
            @click="showModal('login')"
          >
            <CircleUserRound /><span>{{ t("login") }}</span>
          </button>
        </nav>
        <div class="st-exports">
          <select v-model="mime" :aria-label="t('format')" :title="t('format')">
            <option
              v-for="format in availableFormats"
              :key="format.mime"
              :value="format.mime"
            >
              {{ format.label }}
            </option>
          </select>
          <select v-model="scope" :aria-label="t('scope')" :title="t('scope')">
            <option
              v-for="key in ['allLayers', 'activeLayer'] as const"
              :key="key"
              :value="key"
            >
              {{ t(key) }}
            </option>
          </select>
          <button
            type="button"
            :aria-label="t('download')"
            :title="t('download')"
            :disabled="!editor || exporting"
            @click="save('download')"
          >
            <Download />
          </button>
          <button
            type="button"
            class="st-primary"
            :aria-label="t('uploadEdited')"
            :title="t('uploadEdited')"
            :disabled="!editor || exporting"
            @click="save('upload')"
          >
            <Upload /><span>{{ t("uploadEdited") }}</span>
          </button>
        </div>
      </div>
    </header>
    <input
      ref="openInput"
      hidden
      type="file"
      multiple
      accept="image/*,.json"
      @change="choose($event, false)"
    />
    <input
      ref="rawInput"
      hidden
      type="file"
      multiple
      accept="image/*"
      @change="choose($event, true)"
    />
    <main class="st-stage">
      <iframe
        ref="frame"
        class="st-frame"
        :src="iframeSrc"
        :title="t('studio')"
        @load="frameLoaded"
      ></iframe>
    </main>
    <section
      v-if="panel"
      ref="popup"
      class="st-popup"
      :class="{ 'st-menu': panel === 'lang' || panel === 'mode' }"
      :style="panelStyle"
      :aria-label="
        t(
          panel === 'lang'
            ? 'language'
            : panel === 'mode'
              ? 'appearance'
              : panel,
        )
      "
    >
      <template v-if="panel === 'lang'">
        <button
          v-for="lang in state.languages"
          :key="lang.tag"
          type="button"
          :aria-pressed="state.locale === lang.tag"
          @click="
            ctx.setLocale(lang.tag);
            closePanel();
          "
        >
          <Check
            :size="13"
            :style="{
              visibility: state.locale === lang.tag ? 'visible' : 'hidden',
            }"
          />
          <span>{{ lang.name }}</span>
        </button>
      </template>
      <template v-else-if="panel === 'mode'">
        <button
          v-for="mode in ['auto', 'light', 'dark'] as const"
          :key="mode"
          type="button"
          :aria-pressed="state.mode === mode"
          @click="
            ctx.setMode(mode);
            closePanel();
          "
        >
          <Check
            :size="13"
            :style="{ visibility: state.mode === mode ? 'visible' : 'hidden' }"
          />
          <span>{{ t(mode) }}</span>
        </button>
      </template>
      <template v-else-if="panel === 'url'">
        <label class="st-field"
          >{{ t("urlHint") }}
          <textarea
            v-model="urlText"
            rows="3"
            placeholder="https://…"
            @input="
              urlError = undefined;
              remoteRequest?.abort();
            "
          />
        </label>
        <p v-if="urlError" class="st-error" role="alert">{{ t(urlError) }}</p>
        <button
          type="button"
          :class="{ 'st-primary': urlError !== 'cors' }"
          :disabled="!editor || fetching || !urlText.trim()"
          @click="loadUrl"
        >
          {{ t(fetching ? "loading" : "loadUrl") }}
        </button>
        <button
          type="button"
          :class="{ 'st-primary': urlError === 'cors' }"
          :disabled="!urlText.trim()"
          @click="uploadUrls"
        >
          {{ t("directRemote") }}
        </button>
      </template>
      <UploadSettings
        v-else
        v-model:mime="mime"
        v-model:scope="scope"
        :context="ctx"
        :profile="profile"
        :formats="availableFormats"
        @login="showModal('login')"
      />
    </section>
    <QueueDrawer
      v-if="modal === 'queue'"
      :context="ctx"
      @close="modal = undefined"
    />
    <LoginDialog
      v-if="modal === 'login'"
      :context="ctx"
      :editor="editor"
      @close="modal = undefined"
    />
    <div
      v-if="state.error || error || state.notice"
      class="st-toast"
      role="status"
    >
      {{ state.error || error || state.notice }}
      <button v-if="state.error" type="button" @click="ctx.refresh()">
        {{ t("retry") }}
      </button>
      <button
        v-else-if="error"
        type="button"
        :aria-label="t('close')"
        @click="error = ''"
      >
        <X :size="14" />
      </button>
    </div>
  </div>
</template>
