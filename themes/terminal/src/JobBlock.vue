<script setup lang="ts">
import { computed } from "vue";
import { formatBytes, type Upload } from "@picloom/theme-sdk";
import { statusLabel, working, type JobAction } from "./shell";
const props = defineProps<{
  item: Upload;
  formatLink: (url: string) => string;
  index: number;
}>();
defineEmits<{ action: [name: JobAction, item: Upload] }>();
const percent = computed(() =>
  Math.min(100, Math.max(0, Math.round(props.item.progress))),
);
const filled = computed(() => Math.round(percent.value / 5));
</script>
<template>
  <div class="job">
    <div class="job-heading">
      <span class="dim">#{{ index }}</span>
      <span v-if="working(item)" class="spinner" aria-hidden="true"
        ><i
          >⠋<br />⠙<br />⠹<br />⠸<br />⠼<br />⠴<br />⠦<br />⠧<br />⠇<br />⠏</i
        ></span
      >
      <strong>{{ item.name }}</strong>
      <b class="badge" :class="{ error: item.status === 'failed' }"
        >[{{ statusLabel(item) }}]</b
      >
    </div>
    <div class="job-details">
      <span
        class="meter"
        role="progressbar"
        :aria-label="item.name"
        :aria-valuenow="percent"
        aria-valuemin="0"
        aria-valuemax="100"
        >[<b>{{ "█".repeat(filled) }}</b
        >{{ "░".repeat(20 - filled) }}] {{ percent }}%</span
      >
      <span>{{ formatBytes(item.size) }} · {{ item.profileName }}</span>
      <button
        type="button"
        v-if="item.status === 'queued' || item.status === 'uploading'"
        @click="$emit('action', 'cancel', item)"
      >
        [cancel]
      </button>
      <button
        type="button"
        v-if="item.status === 'failed' && item.resumable"
        @click="$emit('action', 'resume', item)"
      >
        [resume]
      </button>
      <button
        type="button"
        v-if="item.status === 'failed' || item.status === 'cancelled'"
        @click="$emit('action', 'dismiss', item)"
      >
        [dismiss]
      </button>
    </div>
    <p v-if="item.error" class="error">{{ item.error }}</p>
    <div v-if="item.result" class="link-output">
      ↳
      <a :href="item.result.url" target="_blank" rel="noopener noreferrer">{{
        formatLink(item.result.url)
      }}</a>
      <button type="button" @click="$emit('action', 'copy', item)">
        [copy]
      </button>
    </div>
  </div>
</template>
