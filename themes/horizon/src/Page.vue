<script setup lang="ts">
import type theme from "./index";
import OrganizationControls from "./OrganizationControls.vue";
import CopySettings from "./CopySettings.vue";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  ArrowUpRight,
  Upload,
  Image,
  Check,
  Copy,
  Pause,
  Play,
  X,
  ChevronUp,
  ChevronDown,
  LoaderCircle,
} from "lucide-vue-next";
import {
  extractClipboardUploads,
  isEditableElement,
  type ThemeContextOf,
} from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
const { context: ctx } = defineProps<{ context: ThemeContextOf<typeof theme> }>();
const { state, t, localized, formatLink } = useTheme(ctx);
function background(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return "";
  return /^https?:\/\//i.test(value) ? value : ctx.asset(value);
}
const scenes = (ctx.config.backgrounds ?? [])
  .map((item) => ({
    url: background(item.url),
    name: item.name,
    tone: item.tone,
  }))
  .filter((scene) => scene.url);
const current = ref(0),
  ready = ref<boolean[]>(scenes.map(() => false));
const availableScenes = computed(() =>
  scenes.flatMap((scene, index) =>
    ready.value[index] ? [{ ...scene, index }] : [],
  ),
);
const currentScene = computed(() => scenes[current.value]);
function sceneName(scene: (typeof scenes)[number], index: number) {
  return (
    localized(scene.name) ||
    t("backgroundName", { number: String(index + 1).padStart(2, "0") })
  );
}
const leadHeading = computed(() =>
  state.value.page === "home"
    ? localized(ctx.config.heading)
    : localized(ctx.config.loginHeading) || t("login"),
);
const leadDescription = computed(() =>
  state.value.page === "home"
    ? state.value.site.description
    : localized(ctx.config.loginDescription),
);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const paused = ref(reduced.matches || ctx.config.rotate === false);
const hidden = ref(document.hidden);
const input = ref<HTMLInputElement>(),
  drag = ref(false),
  queueExpanded = ref(false),
  zen = ref(false),
  username = ref(""),
  password = ref("");
let dragDepth = 0;
const profile = computed(() =>
  state.value.profiles.find(
    (p) => p.id === state.value.selectedProfileId && p.available,
  ),
);
const activeUploading = computed(() =>
  state.value.uploads.some((u) =>
    ["queued", "uploading", "processing"].includes(u.status),
  ),
);
const successCount = computed(
  () => state.value.uploads.filter((u) => u.status === "success").length,
);
const canZen = computed(
  () =>
    state.value.page === "home" &&
    !drag.value &&
    !state.value.error &&
    !activeUploading.value &&
    !(queueExpanded.value && state.value.uploads.length > 0),
);
let zenTimer: ReturnType<typeof setTimeout>;
function wake() {
  zen.value = false;
  clearTimeout(zenTimer);
  if (!canZen.value) return;
  zenTimer = setTimeout(() => {
    if (canZen.value) zen.value = true;
  }, 3800);
}
watch(canZen, () => wake());
watch(
  () => state.value.uploads.length,
  (nextLen, prevLen) => {
    if (nextLen > prevLen) {
      queueExpanded.value = true;
      wake();
    } else if (nextLen === 0) {
      queueExpanded.value = false;
    }
  },
);
const interval = Number(ctx.config.interval) * 1000;
let timer: ReturnType<typeof setInterval>;
function resetTimer() {
  clearInterval(timer);
  if (availableScenes.value.length <= 1) return;
  timer = setInterval(() => {
    if (!paused.value && !hidden.value) next();
  }, interval);
}
watch(() => availableScenes.value.length, resetTimer);
function switchScene(index: number) {
  if (ready.value[index]) {
    current.value = index;
    resetTimer();
  }
}
function next(step = 1) {
  for (let offset = 1; offset <= scenes.length; offset++) {
    const index =
      (current.value + step * offset + scenes.length) % scenes.length;
    if (ready.value[index]) {
      switchScene(index);
      return;
    }
  }
}
function visibility() {
  hidden.value = document.hidden;
  if (!hidden.value) wake();
}
function motion() {
  if (reduced.matches) paused.value = true;
}
function files(list: FileList | File[] | null | undefined) {
  if (list?.length && profile.value) ctx.uploads.add(Array.from(list));
}
function hasFiles(e: DragEvent) {
  return Boolean(e.dataTransfer?.types.includes("Files"));
}
function onDragEnter(e: DragEvent) {
  if (state.value.page !== "home" || !profile.value || !hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  drag.value = true;
  wake();
}
function onDragOver(e: DragEvent) {
  if (state.value.page !== "home" || !profile.value || !hasFiles(e)) return;
  e.preventDefault();
  drag.value = true;
}
function onDragLeave(e: DragEvent) {
  if (!drag.value) return;
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) drag.value = false;
}
function onDrop(e: DragEvent) {
  if (state.value.page !== "home") return;
  if (hasFiles(e)) e.preventDefault();
  resetDrag();
  files(e.dataTransfer?.files);
}
function resetDrag() {
  dragDepth = 0;
  drag.value = false;
}
function paste(e: ClipboardEvent) {
  if (state.value.page !== "home" || !e.clipboardData) return;
  wake();
  if (e.clipboardData.files.length) {
    e.preventDefault();
    files(e.clipboardData.files);
    return;
  }
  if (isEditableElement(e.target)) return;
  const text = e.clipboardData.getData("text/plain").trim();
  if (!text) return;
  const extracted = extractClipboardUploads(e.clipboardData);
  if (
    !extracted.urls.length ||
    extracted.urls.length !== text.split(/\s+/).length
  )
    return;
  e.preventDefault();
  if (profile.value) ctx.uploads.addUrls(extracted.urls);
}
function onCanvasClick() {
  if (profile.value) input.value?.click();
  else if (!state.value.loading && !state.value.user) ctx.navigate("login");
}
async function login() {
  const value = password.value;
  password.value = "";
  await ctx.login(username.value, value);
}
function size(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}
const wakeEvents = [
  "pointermove",
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
  "focusin",
] as const;
onMounted(() => {
  resetTimer();
  wake();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("paste", paste);
  window.addEventListener("dragenter", onDragEnter);
  window.addEventListener("dragover", onDragOver);
  window.addEventListener("dragleave", onDragLeave);
  window.addEventListener("drop", onDrop);
  window.addEventListener("dragend", resetDrag);
  window.addEventListener("blur", resetDrag);
  for (const event of wakeEvents)
    window.addEventListener(event, wake, { passive: true });
  reduced.addEventListener("change", motion);
});
onUnmounted(() => {
  clearInterval(timer);
  clearTimeout(zenTimer);
  document.removeEventListener("visibilitychange", visibility);
  window.removeEventListener("paste", paste);
  window.removeEventListener("dragenter", onDragEnter);
  window.removeEventListener("dragover", onDragOver);
  window.removeEventListener("dragleave", onDragLeave);
  window.removeEventListener("drop", onDrop);
  window.removeEventListener("dragend", resetDrag);
  window.removeEventListener("blur", resetDrag);
  for (const event of wakeEvents) window.removeEventListener(event, wake);
  reduced.removeEventListener("change", motion);
});
</script>
<template>
  <div
    class="horizon"
    :class="{
      'hz-night': currentScene?.tone === 'night',
      'is-zen': zen && canZen,
    }"
    :style="{ '--shade': String(ctx.config.shade) }"
  >
    <div class="hz-scenery" aria-hidden="true">
      <img
        v-for="(scene, index) in scenes"
        :key="index"
        :src="scene.url || undefined"
        alt=""
        :class="{ visible: current === index && ready[index] }"
        @load="
          ready[index] = true;
          if (!ready[current]) current = index;
        "
        @error="
          ready[index] = false;
          if (current === index) next();
        "
      />
    </div>
    <div class="hz-scrim" aria-hidden="true"></div>
    <div class="hz-layout">
      <header class="hz-header">
        <a class="hz-brand" href="/" @click.prevent="ctx.navigate('home')"
          ><img
            v-if="state.site.logoUrl"
            :src="state.site.logoUrl"
            alt=""
          /><span>{{ state.site.name }}</span></a
        >
        <nav class="hz-nav" :aria-label="t('navigation')">
          <select
            v-if="state.locales.length > 1"
            :value="state.locale"
            :aria-label="t('language')"
            @change="ctx.setLocale(($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="lang in state.languages"
              :key="lang.tag"
              :value="lang.tag"
            >
              {{ lang.name }}
            </option>
          </select>
          <a
            class="hz-nav-link"
            :href="
              state.user
                ? '/app/images'
                : state.page === 'home'
                  ? '/login'
                  : '/'
            "
            @click.prevent="
              ctx.navigate(
                state.user ? 'app' : state.page === 'home' ? 'login' : 'home',
              )
            "
            >{{
              t(
                state.user ? "app" : state.page === "home" ? "login" : "home",
              )
            }}<ArrowUpRight :size="14"
          /></a>
        </nav>
      </header>
      <main class="hz-main">
        <div class="hz-open-sky" aria-hidden="true"></div>
        <div class="hz-focus">
          <div v-if="leadHeading || leadDescription" class="hz-lead">
            <h1 v-if="leadHeading">{{ leadHeading }}</h1>
            <p v-if="leadDescription">{{ leadDescription }}</p>
          </div>
          <section
            class="hz-card"
            :class="{ 'is-dragging': drag }"
            :aria-label="t(state.page === 'home' ? 'upload' : 'login')"
          >
            <template v-if="state.page === 'home'">
              <div
                class="hz-canvas"
                :class="{
                  'is-disabled':
                    state.loading || (!profile && Boolean(state.user)),
                }"
                role="button"
                tabindex="0"
                :aria-label="t('choose')"
                :aria-disabled="
                  state.loading || (!profile && Boolean(state.user))
                "
                @click="onCanvasClick"
                @keydown.enter.self.prevent="onCanvasClick"
                @keydown.space.self.prevent="onCanvasClick"
              >
                <div class="hz-canvas-orb" aria-hidden="true">
                  <Upload :size="20" :stroke-width="1.7" />
                </div>
                <strong>
                  <template v-if="drag">{{ t("dropActive") }}</template>
                  <template v-else-if="profile">{{ t("drop") }}</template>
                  <template v-else-if="state.loading">{{
                    t("loading")
                  }}</template>
                  <template v-else-if="!state.user"
                    >{{ t("guestAction") }} →</template
                  >
                  <template v-else>{{ t("noProfile") }}</template>
                </strong>
                <span v-if="profile && !drag">{{
                  t("pasteLimit", { size: size(profile.maxUploadBytes) })
                }}</span>
                <span v-else-if="!drag && !state.user">{{ t("paste") }}</span>
                <input
                  ref="input"
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  @click.stop
                  @change="
                    files(input?.files);
                    if (input) input.value = '';
                  "
                />
              </div>
              <OrganizationControls :context="ctx" :signed-in="!!state.user">
                <template #profile>
                  <select
                    v-if="state.profiles.length > 0"
                    class="hz-profile"
                    :aria-label="t('profile')"
                    :value="state.selectedProfileId"
                    @change="
                      ctx.selectProfile(
                        ($event.target as HTMLSelectElement).value,
                      )
                    "
                  >
                    <option disabled value="">
                      {{ t(state.loading ? "loading" : "selectProfile") }}
                    </option>
                    <option
                      v-for="p in state.profiles"
                      :key="p.id"
                      :value="p.id"
                      :disabled="!p.available"
                    >
                      {{ p.name
                      }}{{
                        !p.available
                          ? " · " + (p.reason || t("unavailable"))
                          : ""
                      }}
                    </option>
                  </select>
                </template>
                <template #tail>
                  <CopySettings
                    :format="state.copy.format"
                    :formats="state.copy.formats"
                    :auto="state.copy.auto"
                    :t="t"
                    @change="
                      (format, auto) => ctx.links.setPreferences(format, auto)
                    "
                  />
                </template>
              </OrganizationControls>
              <p v-if="state.error" class="hz-inline-alert" role="alert">
                <span>{{ state.error }}</span>
                <button type="button" @click="ctx.refresh()">
                  {{ t("retry") }}
                </button>
              </p>
              <div
                v-if="state.uploads.length"
                class="hz-queue"
                aria-live="polite"
              >
                <div class="hz-queue-bar">
                  <button
                    type="button"
                    class="hz-queue-toggle"
                    :aria-expanded="queueExpanded"
                    :aria-label="t(queueExpanded ? 'collapse' : 'expand')"
                    @click="queueExpanded = !queueExpanded"
                  >
                    <LoaderCircle
                      v-if="activeUploading"
                      class="hz-spin"
                      :size="13"
                    />
                    <Check v-else :size="13" class="hz-success" />
                    <span>
                      {{ t("queue") }} · {{ successCount }} /
                      {{ state.uploads.length }}
                    </span>
                    <ChevronDown v-if="queueExpanded" :size="13" />
                    <ChevronUp v-else :size="13" />
                  </button>
                  <button
                    v-if="successCount > 0"
                    type="button"
                    class="hz-copy-all"
                    @click="ctx.links.copyAll()"
                  >
                    {{ t("copyAll") }}
                  </button>
                </div>
                <div v-if="queueExpanded" class="hz-queue-list">
                  <article
                    v-for="item in state.uploads"
                    :key="item.id"
                    class="hz-item"
                  >
                    <div class="hz-item-top">
                      <Check
                        v-if="item.status === 'success'"
                        :size="14"
                        class="hz-success"
                      /><LoaderCircle
                        v-else-if="
                          ['uploading', 'processing'].includes(item.status)
                        "
                        class="hz-spin"
                        :size="14"
                      /><Image v-else :size="14" /><span :title="item.name">{{
                        item.name
                      }}</span>
                      <button
                        v-if="item.result"
                        type="button"
                        :aria-label="t('copy')"
                        @click="ctx.links.copy(item.result!.url)"
                      >
                        <Copy :size="14" />
                      </button>
                      <button
                        v-if="['queued', 'uploading'].includes(item.status)"
                        type="button"
                        :aria-label="t('cancel')"
                        @click="ctx.uploads.cancel(item.id)"
                      >
                        <X :size="14" />
                      </button>
                      <button
                        v-if="['failed', 'cancelled'].includes(item.status)"
                        type="button"
                        :aria-label="t('dismiss')"
                        @click="ctx.uploads.dismiss(item.id)"
                      >
                        <X :size="14" />
                      </button>
                    </div>
                    <p
                      v-if="item.status !== 'success'"
                      :class="{ 'hz-error-text': item.status === 'failed' }"
                    >
                      {{ item.error || t(item.status)
                      }}{{
                        item.status === "uploading"
                          ? " · " + item.progress + "%"
                          : ""
                      }}
                      <button
                        v-if="item.resumable"
                        type="button"
                        @click="ctx.uploads.resume(item.id)"
                      >
                        {{ t("retry") }}
                      </button>
                    </p>
                    <progress
                      v-if="item.status === 'uploading'"
                      :value="item.progress"
                      max="100"
                      :aria-label="t('uploading')"
                    />
                    <input
                      v-if="item.result"
                      class="hz-result"
                      readonly
                      :value="formatLink(item.result.url)"
                      :aria-label="t('result')"
                      @focus="($event.target as HTMLInputElement).select()"
                    />
                  </article>
                </div>
              </div>
            </template>
            <form v-else class="hz-login" @submit.prevent="login">
              <p v-if="state.login.expired" class="hz-help">
                {{ t("expired") }}
              </p>
              <p v-if="state.login.unavailable" class="hz-error-text">
                {{ t("unavailable") }}
              </p>
              <label
                >{{ t("username")
                }}<input
                  v-model="username"
                  required
                  autocomplete="username"
                  :placeholder="t('usernamePlaceholder')"
              /></label>
              <label
                >{{ t("password")
                }}<input
                  v-model="password"
                  required
                  type="password"
                  autocomplete="current-password"
                  :placeholder="t('passwordPlaceholder')"
              /></label>
              <p v-if="state.login.error" class="hz-error-text" role="alert">
                {{ state.login.error }}
              </p>
              <button
                type="submit"
                class="hz-submit"
                :disabled="state.login.busy"
              >
                <LoaderCircle
                  v-if="state.login.busy"
                  class="hz-spin"
                  :size="16"
                />{{ t(state.login.busy ? "loading" : "login") }}
              </button>
              <a
                href="/"
                class="hz-back"
                @click.prevent="ctx.navigate('home')"
                >{{ t("back") }}</a
              >
            </form>
          </section>
        </div>
      </main>
      <footer v-if="scenes.length" class="hz-footer">
        <span v-if="currentScene && ready[current]" class="hz-scene-name">{{
          sceneName(currentScene, current)
        }}</span>
        <div v-if="availableScenes.length > 1" class="hz-scene-controls">
          <button
            v-for="scene in availableScenes"
            :key="scene.index"
            type="button"
            class="hz-scene-dot"
            :class="{ active: current === scene.index }"
            :aria-label="sceneName(scene, scene.index)"
            :aria-pressed="current === scene.index"
            @click="switchScene(scene.index)"
          >
            <span></span>
          </button>
          <button
            type="button"
            class="hz-icon"
            :aria-label="t(paused ? 'play' : 'pause')"
            @click="paused = !paused"
          >
            <Play v-if="paused" :size="13" /><Pause v-else :size="13" />
          </button>
        </div>
      </footer>
    </div>
    <div v-if="state.notice" role="status" class="hz-toast">
      <Check :size="16" />{{ state.notice }}
    </div>
  </div>
</template>
