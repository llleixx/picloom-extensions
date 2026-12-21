<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from "vue";
import type { Choice } from "./shell";
const props = defineProps<{
  title: string;
  choices: Choice[];
  current: string;
  zh: boolean;
}>();
const emit = defineEmits<{
  choose: [value: string];
  preview: [value: string];
  close: [];
}>();
const list = ref<HTMLElement>();
const initialIndex = props.choices.findIndex(
  (item) => item.value === props.current,
);
const active = ref(
  initialIndex >= 0
    ? initialIndex
    : Math.max(
        0,
        props.choices.findIndex((item) => !item.disabled),
      ),
);
function highlight(index: number) {
  active.value = index;
  const item = props.choices[index];
  if (item) emit("preview", item.value);
}
function confirm(index: number) {
  const item = props.choices[index];
  if (item && !item.disabled) emit("choose", item.value);
}
function keydown(event: KeyboardEvent) {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (props.choices.length)
      highlight(
        (active.value +
          (event.key === "ArrowDown" ? 1 : -1) +
          props.choices.length) %
          props.choices.length,
      );
  } else if (event.key === "Enter" || event.key === " ") confirm(active.value);
  else return;
  event.preventDefault();
}
watch(active, () =>
  nextTick(() =>
    list.value
      ?.querySelector(".highlight")
      ?.scrollIntoView({ block: "nearest" }),
  ),
);
onMounted(() => list.value?.focus());
</script>
<template>
  <div class="widget">
    <div class="widget-heading">
      <b>/{{ title }}</b
      ><span>↑ ↓ · {{ zh ? "选择" : "select" }} ↵</span>
      <button type="button" @click="$emit('close')">[Esc ×]</button>
    </div>
    <div
      ref="list"
      class="options"
      role="listbox"
      tabindex="0"
      :aria-label="title"
      :aria-activedescendant="
        choices.length ? 'tt-choice-' + active : undefined
      "
      @keydown="keydown"
    >
      <button
        type="button"
        v-for="(item, i) in choices"
        :id="'tt-choice-' + i"
        :key="item.value"
        role="option"
        tabindex="-1"
        :aria-selected="item.value === current"
        :aria-disabled="item.disabled"
        :class="{ highlight: i === active }"
        @mouseenter="highlight(i)"
        @mousedown.prevent
        @click="confirm(i)"
      >
        <span class="pointer">{{ i === active ? "❯" : " " }}</span
        ><b>{{ item.label }}</b
        ><small>{{ item.detail }}</small>
        <span v-if="item.value === current" class="tick">✓</span>
      </button>
      <p v-if="!choices.length">
        {{ zh ? "暂无可选项" : "No options available" }}
      </p>
    </div>
  </div>
</template>
