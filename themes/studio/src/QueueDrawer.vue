<script setup lang="ts">
import { onMounted, ref } from "vue";
import { formatBytes, type ThemeContextOf } from "@picloom/theme-sdk";
import { useTheme } from "@picloom/theme-sdk/vue";
import { Layers, X } from "lucide-vue-next";
import type theme from "./index";
const props = defineProps<{ context: ThemeContextOf<typeof theme> }>();
const emit = defineEmits<{ close: [] }>();
const { state, ctx, t, formatLink } = useTheme(props.context);
const drawer = ref<HTMLDialogElement>();
onMounted(() => drawer.value!.showModal());
</script>
<template>
  <dialog
    class="st-drawer"
    ref="drawer"
    aria-labelledby="st-queue-title"
    @close="emit('close')"
    @click="
      $event.target === drawer &&
      $event.clientX < drawer.getBoundingClientRect().left &&
      drawer.close()
    "
  >
    <div class="st-section-head">
      <h2 id="st-queue-title">
        <Layers :size="18" />{{ t("queue") }}
        <span class="st-count">{{ state.uploads.length }}</span>
      </h2>
      <button
        type="button"
        v-if="state.uploads.some((item) => item.result)"
        @click="ctx.links.copyAll()"
      >
        {{ t("copyAll") }}
      </button>
      <button type="button" :aria-label="t('close')" @click="drawer?.close()">
        <X :size="18" />
      </button>
    </div>
    <p v-if="!state.uploads.length" class="st-meta">{{ t("queueEmpty") }}</p>
    <article v-for="item in state.uploads" :key="item.id" class="st-upload">
      <div class="st-section-head">
        <strong>{{ item.name }}</strong>
        <span class="st-status" :data-status="item.status"
          >{{ t(item.status) }}
          {{ item.status === "uploading" ? item.progress + "%" : "" }}</span
        >
      </div>
      <small
        >{{ item.sourceUrl || formatBytes(item.size) }} ·
        {{ item.profileName }}</small
      >
      <progress
        v-if="item.status === 'uploading'"
        :value="item.progress"
        max="100"
        :aria-label="t('uploading')"
      />
      <p v-if="item.error" class="st-error">{{ item.error }}</p>
      <div class="st-actions">
        <button
          type="button"
          v-if="['queued', 'uploading'].includes(item.status)"
          @click="ctx.uploads.cancel(item.id)"
        >
          {{ t("cancel") }}
        </button>
        <button
          type="button"
          v-if="item.status === 'failed' && item.resumable"
          @click="ctx.uploads.resume(item.id)"
        >
          {{ t("resume") }}
        </button>
        <button
          type="button"
          v-if="['failed', 'cancelled'].includes(item.status)"
          @click="ctx.uploads.dismiss(item.id)"
        >
          {{ t("dismiss") }}
        </button>
        <template v-if="item.result">
          <input
            readonly
            :value="formatLink(item.result.url)"
            :aria-label="t('result')"
          />
          <button type="button" @click="ctx.links.copy(item.result.url)">
            {{ t("copy") }}
          </button>
        </template>
      </div>
    </article>
  </dialog>
</template>
