<script setup lang="ts">
import { Folder, Tag } from "lucide-vue-next";
import type { ThemeContextOf } from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
import type theme from "./index";
import OrganizationPicker from "./OrganizationPicker.vue";

const { context } = defineProps<{ context: ThemeContextOf<typeof theme> }>();
const { state, t } = useTheme(context);
</script>

<template>
  <div class="st-organization">
    <details v-for="kind in ['tags', 'collections'] as const" :key="kind">
      <summary>
        <component :is="kind === 'tags' ? Tag : Folder" :size="15" />
        {{ t(`organization.${kind}`) }}
        <span class="st-count">{{
          (kind === "tags"
            ? state.organization.tagIds
            : state.organization.collectionIds
          ).length
        }}</span>
      </summary>
      <OrganizationPicker :context="context" :kind="kind" />
    </details>
  </div>
</template>
