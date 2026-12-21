<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import type {
  OrganizationItem,
  OrganizationKind,
  Snapshot,
} from "@picloom/theme-sdk";
import { errorMessage, type Context } from "./shell";
const props = defineProps<{
  ctx: Context;
  state: Snapshot;
  kind: OrganizationKind;
}>();
const emit = defineEmits<{
  close: [];
  switch: [kind: OrganizationKind];
  echo: [line: string];
  remember: [kind: OrganizationKind, items: readonly OrganizationItem[]];
}>();
const zh = computed(() => props.state.locale.startsWith("zh"));
const field = computed(() =>
  props.kind === "tags" ? "tagIds" : "collectionIds",
);
const selected = computed(() => props.state.organization[field.value]);
const query = ref("");
const offset = ref(0);
const total = ref(0);
const items = ref<OrganizationItem[]>([]);
const active = ref(-1);
const list = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
const loading = ref(false);
const creating = ref(false);
const error = ref("");
const pageSize = 50;
const maxSelected = 100;
let generation = 0;
let mounted = true;
async function load() {
  const request = ++generation;
  loading.value = true;
  error.value = "";
  items.value = [];
  active.value = -1;
  try {
    const result = await props.ctx.organization.list(props.kind, {
      q: query.value,
      offset: offset.value,
      limit: pageSize,
    });
    if (request !== generation) return;
    items.value = result.items;
    total.value = result.total;
    emit("remember", props.kind, result.items);
  } catch (e) {
    if (request === generation) error.value = errorMessage(e);
  } finally {
    if (request === generation) loading.value = false;
  }
}
watch(query, () => {
  offset.value = 0;
});
watch([query, offset], load, { immediate: true });
onMounted(() => input.value?.focus());
onUnmounted(() => {
  generation++;
  mounted = false;
});
function toggle(item: OrganizationItem) {
  const ids = selected.value;
  const remove = ids.includes(item.id);
  if (!remove && ids.length >= maxSelected) return;
  props.ctx.organization.select({
    ...props.state.organization,
    [field.value]: remove
      ? ids.filter((id) => id !== item.id)
      : [...ids, item.id],
  });
  emit("echo", "/" + props.kind + (remove ? " - " : " + ") + item.name);
}
async function create() {
  const name = query.value.trim();
  if (!name || creating.value || selected.value.length >= maxSelected) return;
  creating.value = true;
  try {
    const item = await props.ctx.organization.create(props.kind, name);
    emit("remember", props.kind, [item]);
    if (!mounted) return;
    if (!selected.value.includes(item.id)) toggle(item);
    query.value = "";
    nextTick(() => input.value?.focus());
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    creating.value = false;
  }
}
function move(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const count = items.value.length;
    if (!count) return;
    active.value =
      active.value < 0
        ? event.key === "ArrowDown"
          ? 0
          : count - 1
        : (active.value + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
    list.value?.focus();
    nextTick(() =>
      list.value
        ?.querySelector(".highlight")
        ?.scrollIntoView({ block: "nearest" }),
    );
  } else if (
    (event.key === " " || event.key === "Enter") &&
    event.target === list.value
  ) {
    const item = items.value[active.value];
    if (item) toggle(item);
  } else if (event.key === "Enter" && event.target === input.value) {
    const exact = items.value.find(
      (item) => item.name.toLowerCase() === query.value.trim().toLowerCase(),
    );
    if (exact) toggle(exact);
    else if (query.value.trim()) void create();
    else if (items.value[0]) toggle(items.value[0]);
  } else return;
  event.preventDefault();
}
</script>
<template>
  <div class="widget org">
    <div class="widget-heading">
      <b>/{{ kind }}</b
      ><span>{{ selected.length }}/100</span
      ><button type="button" @click="$emit('close')">[Esc ×]</button>
    </div>
    <div class="org-tabs">
      <button
        type="button"
        v-for="tab in ['tags', 'collections'] as const"
        :key="tab"
        :aria-pressed="tab === kind"
        @click="$emit('switch', tab)"
      >
        {{
          tab === "tags" ? (zh ? "标签" : "Tags") : zh ? "集合" : "Collections"
        }}
      </button>
    </div>
    <div class="search">
      <span>⌕</span>
      <input
        ref="input"
        v-model="query"
        type="search"
        :aria-label="zh ? '筛选或新建' : 'Filter or create'"
        :placeholder="zh ? '筛选或输入新名称…' : 'Filter or type a new name…'"
        @keydown="move"
      />
      <button
        type="button"
        :disabled="!query.trim() || creating || selected.length >= 100"
        @click="create"
      >
        [+ {{ zh ? "新建" : "Create" }}]
      </button>
    </div>
    <p v-if="error" class="error" role="alert">
      {{ error }} <button type="button" @click="load">[↻]</button>
    </p>
    <p v-else-if="loading" role="status">{{ zh ? "加载中…" : "Loading…" }}</p>
    <p v-else-if="!items.length">{{ zh ? "没有匹配项" : "No matches" }}</p>
    <div
      ref="list"
      class="options"
      role="listbox"
      :aria-label="kind"
      aria-multiselectable="true"
      tabindex="0"
      :aria-activedescendant="items[active] ? 'tt-org-' + active : undefined"
      @keydown="move"
      @focus="active = Math.max(0, active)"
    >
      <button
        type="button"
        v-for="(item, i) in items"
        :id="'tt-org-' + i"
        :key="item.id"
        role="option"
        tabindex="-1"
        :aria-selected="selected.includes(item.id)"
        :disabled="!selected.includes(item.id) && selected.length >= 100"
        :class="{ highlight: i === active }"
        @mousedown.prevent
        @click="
          active = i;
          list?.focus();
          toggle(item);
        "
      >
        <b>{{ selected.includes(item.id) ? "[✓]" : "[ ]" }}</b> {{ item.name }}
      </button>
    </div>
    <div class="widget-foot">
      <small>↑ ↓ · Space · ↵</small>
      <template v-if="total > pageSize"
        ><button
          type="button"
          :disabled="!offset || loading"
          @click="offset -= pageSize"
        >
          [‹ {{ zh ? "上一页" : "Prev" }}]
        </button>
        {{ offset + 1 }}–{{ Math.min(offset + pageSize, total) }} / {{ total }}
        <button
          type="button"
          :disabled="offset + pageSize >= total || loading"
          @click="offset += pageSize"
        >
          [{{ zh ? "下一页" : "Next" }} ›]
        </button></template
      >
    </div>
  </div>
</template>
