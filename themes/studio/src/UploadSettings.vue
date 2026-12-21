<script setup lang="ts">
import {
  formatBytes,
  type Profile,
  type ThemeContextOf,
} from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
import type theme from "./index";
import type { ExportScope } from "./miniPaint";
import OrganizationControls from "./OrganizationControls.vue";
import CopySettings from "./CopySettings.vue";
const props = defineProps<{
  context: ThemeContextOf<typeof theme>;
  profile?: Profile;
  formats: readonly { mime: string; label: string }[];
}>();
const mime = defineModel<string>("mime", { required: true });
const scope = defineModel<ExportScope>("scope", { required: true });
const emit = defineEmits<{ login: [] }>();
const { state, ctx, t } = useTheme(props.context);
</script>
<template>
  <h2>{{ t("settings") }}</h2>
  <div class="st-export-fields">
    <label class="st-field"
      >{{ t("format") }}
      <select v-model="mime">
        <option
          v-for="format in formats"
          :key="format.mime"
          :value="format.mime"
        >
          {{ format.label }}
        </option>
      </select>
    </label>
    <label class="st-field"
      >{{ t("scope") }}
      <select v-model="scope">
        <option
          v-for="key in ['allLayers', 'activeLayer'] as const"
          :key="key"
          :value="key"
        >
          {{ t(key) }}
        </option>
      </select>
    </label>
  </div>
  <label class="st-field"
    >{{ t("profile") }}
    <select
      :value="state.selectedProfileId"
      @change="ctx.selectProfile(($event.target as HTMLSelectElement).value)"
    >
      <option value="" disabled>{{ t("selectProfile") }}</option>
      <option
        v-for="p in state.profiles"
        :key="p.id"
        :value="p.id"
        :disabled="!p.available"
      >
        {{ p.name
        }}{{ !p.available ? " · " + (p.reason || t("unavailable")) : "" }}
      </option>
    </select>
  </label>
  <p v-if="profile" class="st-meta">
    {{ t("limit", { size: formatBytes(profile.maxUploadBytes) }) }} ·
    {{ profile.allowedMimeTypes.join(", ") }}
  </p>
  <p v-else class="st-meta">{{ t("noProfile") }}</p>
  <OrganizationControls v-if="state.user" :context="ctx" />
  <div v-else class="st-guest">
    <p class="st-meta">{{ t("guestHint") }}</p>
    <button type="button" @click="emit('login')">{{ t("login") }}</button>
  </div>
  <div class="st-copy"><CopySettings :context="ctx" /></div>
</template>
