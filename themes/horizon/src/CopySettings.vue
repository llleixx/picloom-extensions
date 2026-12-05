<script setup lang="ts">
import type { ThemeContextOf } from "@picloom/theme-sdk";
import type theme from "./index";
import { onMounted, onUnmounted, ref } from "vue";
import { Check, ChevronUp } from "lucide-vue-next";
const props = defineProps<{
  format: string;
  formats: readonly string[];
  auto: boolean;
  t: ThemeContextOf<typeof theme>["t"];
}>();
const emit = defineEmits<{ change: [format: string, auto: boolean] }>();
const root = ref<HTMLDetailsElement>();
function close() {
  if (!root.value) return;
  root.value.open = false;
  root.value.querySelector("summary")?.focus({ preventScroll: true });
}
function choose(format: string) {
  emit("change", format, props.auto);
  close();
}
function outside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node))
    root.value?.removeAttribute("open");
}
function escape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !root.value?.open) return;
  event.preventDefault();
  event.stopPropagation();
  close();
}
function focusOut(event: FocusEvent) {
  if (event.relatedTarget && !root.value?.contains(event.relatedTarget as Node))
    root.value?.removeAttribute("open");
}
onMounted(() => {
  document.addEventListener("pointerdown", outside);
  document.addEventListener("keydown", escape, true);
});
onUnmounted(() => {
  document.removeEventListener("pointerdown", outside);
  document.removeEventListener("keydown", escape, true);
});
</script>
<template>
  <details ref="root" class="hz-copy" @focusout="focusOut">
    <summary
      role="button"
      :title="`${t('copyFormat')}: ${format}`"
      :aria-label="`${t('copyFormat')}: ${format}`"
    >
      <span>{{ format }}</span>
      <ChevronUp :size="12" class="hz-copy-chevron" aria-hidden="true" />
    </summary>
    <div class="hz-copy-menu">
      <div role="group" :aria-label="t('copyFormat')">
        <button
          v-for="value in formats"
          :key="value"
          type="button"
          class="hz-copy-format"
          :aria-pressed="value === format"
          @click="choose(value)"
        >
          <span class="hz-copy-check" aria-hidden="true"
            ><Check v-if="value === format" :size="13"
          /></span>
          {{ value }}
        </button>
      </div>
      <label class="hz-copy-auto">
        <input
          type="checkbox"
          :checked="auto"
          @change="
            $emit('change', format, ($event.target as HTMLInputElement).checked)
          "
        />{{ t("autoCopy") }}
      </label>
    </div>
  </details>
</template>
<style scoped>
.hz-copy {
  position: relative;
  z-index: 15;
  color: var(--muted);
  font-size: 12px;
}
.hz-copy summary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 8px;
  border-radius: 8px;
  list-style: none;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background 0.2s,
    color 0.2s;
}
.hz-copy summary::-webkit-details-marker {
  display: none;
}
.hz-copy summary:hover,
.hz-copy[open] summary {
  color: var(--paper);
  background: rgba(255, 255, 255, 0.12);
}
.hz-copy-chevron {
  opacity: 0.72;
  transition: transform 0.2s;
}
.hz-copy[open] .hz-copy-chevron {
  transform: rotate(180deg);
}
.hz-copy-menu {
  position: absolute;
  bottom: calc(100% + 10px);
  right: 0;
  z-index: 25;
  width: min(216px, calc(100vw - 32px));
  padding: 8px;
  border: 1px solid var(--edge);
  border-radius: 14px;
  background: var(--popover);
  color: var(--paper);
  box-shadow: 0 16px 44px rgba(3, 12, 28, 0.32);
  backdrop-filter: blur(28px) saturate(150%);
  -webkit-backdrop-filter: blur(28px) saturate(150%);
}
.hz-copy-format {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 34px;
  padding: 7px 9px;
  border-radius: 8px;
  text-align: left;
  font-size: 12px;
}
.hz-copy-format:hover,
.hz-copy-format[aria-pressed="true"] {
  background: color-mix(in srgb, var(--mint) 12%, transparent);
  color: var(--mint);
}
.hz-copy-check {
  display: flex;
  width: 13px;
  flex-shrink: 0;
}
.hz-copy-auto {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  margin-top: 6px;
  padding: 10px 9px 4px;
  border-top: 1px solid var(--edge);
  font-size: 12px;
  cursor: pointer;
}
.hz-copy-auto input {
  margin: 0;
  accent-color: var(--mint);
}
@media (pointer: coarse) {
  .hz-copy summary {
    min-height: 36px;
  }
  .hz-copy-format,
  .hz-copy-auto {
    min-height: 42px;
  }
}
</style>
