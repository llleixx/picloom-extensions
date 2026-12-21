<script setup lang="ts">
import type { ThemeContextOf } from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
import type theme from "./index";

const { context } = defineProps<{ context: ThemeContextOf<typeof theme> }>();
const { state, t } = useTheme(context);
</script>

<template>
  <label class="st-field">
    {{ t("copyFormat") }}
    <select
      :value="state.copy.format"
      @change="
        context.links.setPreferences(
          ($event.target as HTMLSelectElement).value,
          state.copy.auto,
        )
      "
    >
      <option v-for="format in state.copy.formats" :key="format">
        {{ format }}
      </option>
    </select>
  </label>
  <label class="st-check">
    <input
      type="checkbox"
      :checked="state.copy.auto"
      @change="
        context.links.setPreferences(
          state.copy.format,
          ($event.target as HTMLInputElement).checked,
        )
      "
    />
    {{ t("autoCopy") }}
  </label>
</template>
