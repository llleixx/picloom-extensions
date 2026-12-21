<script setup lang="ts">
import { computed } from "vue";
import { formatBytes, type Snapshot, type Profile } from "@picloom/theme-sdk";
import { renderAsciiBanner, quickCommands, description } from "./shell";
const props = defineProps<{ state: Snapshot; profile?: Profile }>();
defineEmits<{ run: [command: string] }>();
const title = computed(() => props.state.site.name.trim() || "Picloom");
const banner = computed(() => renderAsciiBanner(title.value));
const bannerCols = computed(() => banner.value?.indexOf("\n") ?? 54);
</script>

<template>
  <div class="boot">
    <pre class="landscape" aria-hidden="true">
⠀⠀⠀⠀⠀⠀⠀⠀⠄⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠄⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠁⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠰⠄⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⢀⠀⠀⠀⠀⠀⢀⣀⣀⣄⣀⣀⠀⠀⠀⠀⡀⠀⠀⠀⠀⠀⢄⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠠⠀⠀⠀⠀⠈⠀⠀⠀⠀⠀⠀⠀⠀⠀⠂⠀⠀⠐⠀⠀⠀⠀⠀⠀⠀⠀⠂⠁⠀⠀⠀⢀⠀⠀⠠⠀⠀⠀⣠⣴⣿⣿⣿⣿⣿⣿⣿⣿⣷⣤⡀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠄⠀⠀⠀⡀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠁⠄⠀⠀⠀⠀⠁⠀⡀⠀⠊⠀⠀⠀⠀⠀⠀⠀⢀⣾⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣆⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠂⠀⠀⠀⠀⠀⠄⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⢀⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣇⠀⠀⠀⠀⠀⠠⠀⠀⠀⠀⠀⢀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠂⠀⠀⠀⠀⠀⠀⠀⠀⠀⠠⠀⠀⠀⠐⠀⠈⠀⠀⠀⠀⠀⢸⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⡀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠠⠀⠀⠀⠀⠀⢀⢔⠱⡀⠀⠀⠀⠀⠀⠂⠀⠐⠀⠀⢀⠀⠀⠀⠀⠔⡁⠄⠓⢶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⠀⠀⠀⠀⠈⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⡠⠊⡠⠊⣈⢆⠀⠀⠀⠀⠀⠀⠀⢀⠔⠃⠑⡢⡠⠊⠁⡀⠄⠂⠁⡑⢶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⡖⠀⠀⠀⠀⠀⠀⠀⠀⠀⠐⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⡠⠊⡠⠎⢂⠕⠁⣠⠳⢢⢄⡀⠀⣀⠔⡁⠄⠂⠁⡀⠄⠂⠁⡀⠄⠂⠁⡀⠄⠳⣶⣶⣶⣶⣶⣶⣶⣶⣶⡖⡠⠢⢄⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⠀⠀⢀⣄⡀⠀⠀⠀⠀⠀⢀⠔⡢⠋⢀⢔⠡⠐⠊⢀⠔⡁⡤⠊⢙⢆⠁⡀⠄⠂⠁⡀⠄⠂⠁⡀⠄⠂⠁⡀⠄⠂⠉⡲⣶⣶⣶⣶⣶⠶⡢⡊⠄⠂⠁⡉⠦⢄⠀⠀⠀⠀⠀⠀⠀⠀⠀
⠀⠀⠀⠀⠀⠀⡠⠊⠁⡀⠌⠢⢄⠀⢀⠔⡡⢊⢠⠔⠉⠀⠀⠀⠄⠂⠡⠊⢀⠴⠑⡨⠓⢄⠄⠂⠁⡀⠄⠂⠁⡀⠄⠂⠁⡀⠄⠂⠁⡀⠌⠲⡒⠀⡠⠊⠁⡀⠄⠂⠁⡀⠄⠂⠉⡢⢄⠀⠀⠀⠀⠀⠀
⠀⠀⠀⢀⠤⡊⠄⣂⡥⣄⣄⡂⠁⣩⡢⠚⢈⠔⠁⡀⠄⠂⠀⠀⠀⠠⠐⠈⠁⠠⡊⢄⠖⠁⡱⢆⠁⡀⠄⣂⠕⣊⠦⣂⠁⡀⠄⠂⠁⡀⠄⠂⠉⡊⠄⠂⠁⡀⠄⠂⠁⡀⠄⠂⠁⡀⠄⠋⠢⣄⠀⠀⠀
⠀⡠⠔⠃⢁⠔⠊⡡⠊⢀⠴⠙⡩⠊⢀⡔⠅⠂⠁⠀⠀⠀⠀⠀⠀⠀⠀⠄⠂⠁⠀⢁⠠⠚⢈⠔⠑⡴⠎⢂⠕⠁⣠⡪⠕⡊⠖⢆⠁⡀⠄⠂⠁⡀⠄⠂⠁⡀⣄⣖⠟⠒⡤⡂⠁⡀⠄⠂⠁⡀⠍⠢⢄
⠊⣀⢤⠞⠁⣠⠪⢐⠜⠁⡠⡊⢄⠖⠁⠀⢀⠠⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠐⠈⠀⠀⡐⠅⡢⠋⢀⢔⢡⠴⡚⠍⠃⠉⠁⠈⠃⠉⡢⢄⠂⠁⡀⠄⡢⠕⢋⠕⠁⣠⠪⢐⠜⠑⡢⣄⠂⠁⣀⡤⠖⠋
⢋⢕⠡⡰⠊⢀⠔⡁⠄⠊⠁⠐⢁⠠⠐⠈⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⡠⠤⠓⡒⠦⠤⠴⡝⠎⠋⠉⠁⠉⠉⠉⠁⠈⠉⠉⠉⠁⠋⠣⣶⠋⢀⢔⠡⡰⠊⠀⠔⡁⡤⠊⢁⡴⠝⠋⡉⠄⠃⠉
⠙⡢⢎⡀⠔⠃⠁⠀⢀⠠⠐⠈⠀⢀⡠⠤⢄⣀⠀⠀⠀⠀⠀⠀⠀⠀⡠⠤⠊⡉⠅⠋⠉⠈⠀⠊⠁⠈⠁⠉⠈⠀⠁⠈⠁⠀⠈⠈⠉⠉⠉⠈⠁⠉⠕⠫⠤⡮⠤⠤⠦⡥⠬⠔⠊⡉⠍⠊⠉⠈⠈⠈⠉
⠉⠉⠈⠋⠒⣤⡐⠈⠀⢀⡠⠔⠊⡉⠌⠋⠉⠉⠍⠋⠑⡒⠤⠤⠊⡉⠍⠊⠉⠁⠉⠀⠁⠉⠀⠈⠁⠉⠈⠈⠁⠈⠁⠉⠁⠁⠀⠈⠈⠈⠀⠈⠁⠉⠈⠀⠉⠈⠈⠋⠁⠉⠁⠊⠉⠉⠉⠁⠁⠈⠉⠉⠈
⠉⠁⠉⠈⠉⠉⠌⠓⠊⡁⠍⠋⠁⠉⠀⠉⠁⠉⠁⠁⠈⠈⠉⠋⠉⠈⠀⠀⠉⠁⠁⠀⠀⠈⠉⠁⠁⠁⠀⠈⠀⠀⠁⠀⠁⠈⠀⠀⠀⠀⠈⠈⠉⠉⠁⠈⠉⠉⠈⠈⠈⠀⠉⠀⠀⠀⠁⠁⠀⠁⠁⠀⠁
⠀⠀⠀⠉⠁⠀⠁⠀⠉⠈⠁⠀⠁⠉⠀⠉⠁⠉⠀⠈⠀⠈⠁⠁⠁⠀⠀⠁⠈⠀⠀⠁⠀⠈⠀⠈⠈⠀⠉⠉⠉⠀⠀⠀⠀⠀⠀⠀⠀⠈⠀⠀⠀⠈⠁⠀⠀⠀⠈⠈⠉⠀⠈⠈⠀⠀⠀⠀⠉⠀⠈⠁⠀
⠉⠀⠉⠀⠀⠈⠀⠁⠀⠈⠉⠁⠈⠀⠀⠀⠉⠈⠉⠈⠀⠈⠀⠁⠀⠁⠉⠀⠀⠀⠁⠀⠀⠈⠀⠀⠀⠀⠀⠁⠀⠀⠀⠀⠁⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠁⠀⠉⠈⠈⠀⠈⠀⠈⠁⠀⠈⠀⠀⠈⠀⠀
⠀⠁⠁⠁⠈⠀⠁⠀⠈⠀⠉⠀⠈⠀⠀⠉⠈⠀⠁⠈⠀⠉⠀⠁⠀⠀⠁⠁⠀⠀⠁⠀⠀⠀⠀⠀⠉⠈⠀⠀⠁⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠁⠀⠀⠁⠀⠉⠁⠀⠀⠁⠀⠀⠉⠀⠀⠀⠀⠀⠁⠀⠀</pre>
    <pre
      v-if="banner"
      class="wordmark"
      :style="{ '--cols': bannerCols }"
      role="img"
      :aria-label="title"
      >{{ banner }}</pre>
    <h1 v-else class="banner-title">{{ title }}</h1>
    <p v-if="state.site.description" class="description">
      {{ state.site.description }}
    </p>
    <div class="diagnostics">
      <div class="box-edge" aria-hidden="true">
        ╭── <b>session.env</b> <i />╮
      </div>
      <dl>
        <dt>USER</dt>
        <dd>{{ state.user?.name || "guest" }}</dd>
        <dt>PROFILE</dt>
        <dd>{{ profile?.name || "—" }}</dd>
        <dt>QUOTA</dt>
        <dd>
          {{ profile ? "≤ " + formatBytes(profile.maxUploadBytes) : "—" }}
        </dd>
        <dt>MIME</dt>
        <dd>{{ profile?.allowedMimeTypes.join(", ") || "—" }}</dd>
        <dt>FORMAT</dt>
        <dd>
          {{ state.copy.format }}
          <small>· auto:{{ state.copy.auto ? "on" : "off" }}</small>
        </dd>
      </dl>
      <div class="box-edge" aria-hidden="true">╰<i />╯</div>
    </div>
    <div class="quick-actions">
      <button
        type="button"
        v-for="cmd in quickCommands"
        :key="cmd"
        @click="$emit('run', '/' + cmd)"
      >
        <b>/{{ cmd }}</b
        ><span>{{ description(cmd, state.locale) }}</span>
      </button>
    </div>
  </div>
</template>
