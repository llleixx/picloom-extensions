<script setup lang="ts">
import { onMounted, ref } from "vue";
import { X } from "lucide-vue-next";
import type { ThemeContextOf } from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
import type theme from "./index";
import type { MiniPaintWindow } from "./miniPaint";
import { stashProject, takeStashedProject } from "./session";

const props = defineProps<{
  context: ThemeContextOf<typeof theme>;
  editor?: MiniPaintWindow;
}>();
const emit = defineEmits<{ close: [] }>();
const { ctx, state, t } = useTheme(props.context);
const dialog = ref<HTMLDialogElement>();
const username = ref("");
const password = ref("");
const captureFailed = ref(false);
onMounted(() => dialog.value!.showModal());

async function signIn() {
  if (state.value.login.busy) return;
  captureFailed.value = false;
  try {
    if (props.editor) stashProject(props.editor);
  } catch {
    captureFailed.value = true;
    return;
  }

  const url = new URL(location.href);
  const temporaryReturn = !url.searchParams.has("return");
  if (temporaryReturn) {
    url.searchParams.set("return", location.pathname + location.search);
    history.replaceState(null, "", url);
  }
  const secret = password.value;
  password.value = "";
  try {
    await ctx.login(username.value, secret);
  } finally {
    if (!ctx.getSnapshot().user) {
      takeStashedProject();
      if (temporaryReturn) {
        const current = new URL(location.href);
        current.searchParams.delete("return");
        history.replaceState(null, "", current);
      }
    }
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="st-login-title"
    class="st-login"
    @close="emit('close')"
    @click="$event.target === dialog && !state.login.busy && dialog.close()"
    @cancel="state.login.busy && $event.preventDefault()"
  >
    <form @submit.prevent="signIn">
      <div class="st-section-head">
        <h2 id="st-login-title">{{ t("login") }}</h2>
        <button
          type="button"
          :aria-label="t('close')"
          :disabled="state.login.busy"
          @click="dialog?.close()"
        >
          <X :size="16" />
        </button>
      </div>
      <p v-if="state.login.expired">{{ t("expired") }}</p>
      <p v-if="state.login.unavailable" class="st-error" role="alert">
        {{ t("loginUnavailable") }}
      </p>
      <label class="st-field"
        >{{ t("username") }}
        <input
          name="username"
          v-model="username"
          autocomplete="username"
          autofocus
          required
        />
      </label>
      <label class="st-field"
        >{{ t("password") }}
        <input
          name="password"
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
        />
      </label>
      <p
        v-if="state.login.error || captureFailed"
        class="st-error"
        role="alert"
      >
        {{ captureFailed ? t("stashError") : state.login.error }}
      </p>
      <button type="submit" class="st-primary" :disabled="state.login.busy">
        {{ t(state.login.busy ? "signingIn" : "login") }}
      </button>
    </form>
  </dialog>
</template>
