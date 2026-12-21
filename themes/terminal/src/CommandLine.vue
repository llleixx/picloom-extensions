<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  commands,
  commandNames,
  description,
  parseOrgOps,
  resolveCommand,
  unquote,
  usage,
  type ArgOption,
  type Command,
} from "./shell";

const props = defineProps<{
  user: string;
  host: string;
  locale: string;
  history: readonly string[];
  args: Partial<Record<Command, readonly ArgOption[]>>;
}>();
const emit = defineEmits<{ run: [command: string]; focus: [] }>();
const input = ref<HTMLInputElement>();
const menu = ref<HTMLElement>();
const line = ref("");
const open = ref(false);
const active = ref(0);
const picked = ref(false);
let historyIndex = props.history.length;
let draft = "";
interface Match {
  cmd?: Command;
  value: string;
  detail: string;
}
const normArg = (s: string) =>
  s
    .replace(/^([+-−])\s+/, "$1")
    .replace(/^#/, "")
    .toLowerCase();
const matches = computed<Match[]>(() => {
  const trimmed = line.value.trimStart();
  const prefixSlash = trimmed.startsWith("/") || !trimmed ? "/" : "";
  const text = trimmed.replace(/^\//, "");
  const [word = ""] = text.split(/\s+/);
  const w = word.toLowerCase();
  const key = resolveCommand(w);
  if (/\s/.test(text)) {
    if (!key) return [];
    const rawPrefix = text.slice(word.length).replace(/^\s+/, "");
    const cmdText = prefixSlash + w;
    const options = props.args[key] || [];

    if (key === "tags" || key === "collections") {
      let splitAt = -1;
      let quote = "";
      for (let i = 0; i < rawPrefix.length; i++) {
        const ch = rawPrefix[i]!;
        if (quote) {
          if (ch === quote) quote = "";
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (/\s/.test(ch)) {
          splitAt = i + 1;
        }
      }
      if (splitAt > 0) {
        const head = rawPrefix.slice(0, splitAt);
        const last = rawPrefix.slice(splitAt);
        const parsedHead = parseOrgOps(head);
        if (
          parsedHead.length > 0 &&
          !(
            parsedHead.length === 1 &&
            /^(?:ls|list|clear|none)$/i.test(parsedHead[0]!.name)
          )
        ) {
          const explicitSign =
            last.startsWith("-") || last.startsWith("−")
              ? "remove"
              : last.startsWith("+")
                ? "add"
                : undefined;
          const tailOp =
            explicitSign ??
            (/(?:^|\s)(?:[-−]|rm|remove|del)\s*$/i.test(head)
              ? "remove"
              : parsedHead.at(-1)!.op);
          const wantPrefix = tailOp === "remove" ? "- " : "+ ";
          const signPrefix = explicitSign ? last[0]! : "";
          const typed = new Set(parsedHead.map((p) => p.name.toLowerCase()));
          const needle = last
            .replace(/^[+-−]/, "")
            .replace(/^['"]/, "")
            .toLowerCase();
          return options
            .filter(
              (opt) => opt.value.startsWith(wantPrefix) && opt.value.length > 2,
            )
            .flatMap((opt) => {
              const token = opt.value.slice(2);
              const plain = unquote(token).toLowerCase();
              if (typed.has(plain) || !plain.startsWith(needle)) return [];
              return [
                {
                  value: cmdText + " " + head + signPrefix + token,
                  detail: opt.detail,
                },
              ];
            });
        }
      }
    }

    const normPrefix = normArg(rawPrefix);
    return options
      .filter(
        (opt) =>
          !(
            opt.value.endsWith(" ") &&
            rawPrefix.toLowerCase() === opt.value.toLowerCase()
          ) && normArg(opt.value).startsWith(normPrefix),
      )
      .map((opt) => ({ value: cmdText + " " + opt.value, detail: opt.detail }));
  }
  return commandNames
    .filter(
      (name) =>
        name.startsWith(w) ||
        commands[name].slice(2).some((alias) => alias.startsWith(w)),
    )
    .map((name) => {
      const aliases = commands[name].slice(2);
      const base = description(name, props.locale);
      return {
        cmd: name,
        value: prefixSlash + name,
        detail: aliases.length ? `${base} (${aliases.join(", ")})` : base,
      };
    });
});
const visible = computed(() => open.value && matches.value.length > 0);
watch(() => props.history.length, resetHistory);
watch(active, () =>
  nextTick(() =>
    menu.value
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" }),
  ),
);
function focus() {
  input.value?.focus({ preventScroll: true });
}
function resetHistory() {
  historyIndex = props.history.length;
  draft = "";
}
function reset() {
  line.value = "";
  open.value = false;
  active.value = 0;
  picked.value = false;
  resetHistory();
}
function edit() {
  open.value = line.value.trim().length > 0;
  active.value = 0;
  picked.value = false;
  resetHistory();
}
function fillInput(value: string, keepOpen = false) {
  line.value = value;
  open.value = keepOpen;
  active.value = 0;
  picked.value = false;
  focus();
  nextTick(() => input.value?.setSelectionRange(value.length, value.length));
}
function accept(value: string) {
  if (value.endsWith(" ")) {
    fillInput(value, true);
    return;
  }
  send(value);
}
function send(value: string) {
  reset();
  emit("run", value);
}
function keydown(event: KeyboardEvent) {
  if (
    event.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey
  )
    return;
  const hit = matches.value[active.value];
  switch (event.key) {
    case "Escape":
      if (!open.value) return;
      open.value = false;
      break;
    case "Tab": {
      if (event.shiftKey || !matches.value.length) {
        open.value = false;
        return;
      }
      if ((visible.value && hit) || matches.value.length === 1) {
        const chosen = (visible.value ? hit : matches.value[0])!;
        const needsArgSpace = Boolean(
          chosen.cmd && usage[chosen.cmd] && props.args[chosen.cmd]?.length,
        );
        const nextVal = needsArgSpace ? chosen.value + " " : chosen.value;
        fillInput(nextVal, nextVal.endsWith(" "));
      } else {
        open.value = true;
        active.value = 0;
        picked.value = false;
      }
      break;
    }
    case "Enter": {
      const bare = line.value.trimStart().replace(/^\//, "");
      const hasArgs = /\s/.test(bare);
      const exactCmd = !hasArgs && Boolean(resolveCommand(bare.toLowerCase()));
      if (visible.value && hit && (picked.value || (!hasArgs && !exactCmd)))
        accept(hit.value);
      else send(line.value);
      break;
    }
    case "ArrowUp":
    case "ArrowDown": {
      const dir = event.key === "ArrowUp" ? -1 : 1;
      if (visible.value) {
        active.value =
          (active.value + dir + matches.value.length) % matches.value.length;
        picked.value = true;
      } else {
        if (historyIndex === props.history.length) draft = line.value;
        historyIndex = Math.max(
          0,
          Math.min(props.history.length, historyIndex + dir),
        );
        line.value = props.history[historyIndex] ?? draft;
        open.value = false;
        nextTick(() =>
          input.value?.setSelectionRange(line.value.length, line.value.length),
        );
      }
      break;
    }
    default:
      return;
  }
  event.preventDefault();
}
defineExpose({ focus, reset });
</script>
<template>
  <div class="command-dock">
    <div v-if="visible" ref="menu" class="widget completion">
      <div class="widget-heading">
        <b>{{ locale.startsWith("zh") ? "命令补全" : "Command completion" }}</b
        ><span>↑ ↓ · Tab · ↵ · Esc</span>
      </div>
      <div
        id="tt-completions"
        class="options"
        role="listbox"
        aria-label="Commands"
      >
        <button
          type="button"
          v-for="(match, i) in matches"
          :id="'tt-cmd-' + i"
          :key="match.value"
          role="option"
          :aria-selected="i === active"
          tabindex="-1"
          @mouseenter="active = i"
          @mousedown.prevent
          @click="accept(match.value)"
        >
          <span class="pointer">{{ i === active ? "❯" : " " }}</span
          ><b>{{ match.value }}</b
          ><small>{{ match.detail }}</small>
        </button>
      </div>
    </div>
    <div class="prompt-line">
      <label for="tt-command"
        ><b>{{ user }}@{{ host }}</b
        ><span>:~/uploads</span> <strong>❯</strong></label
      >
      <div class="command-field">
        <input
          id="tt-command"
          ref="input"
          v-model="line"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          :aria-label="
            locale.startsWith('zh') ? '终端命令' : 'Terminal command'
          "
          :aria-expanded="visible"
          :aria-controls="visible ? 'tt-completions' : undefined"
          :aria-activedescendant="visible ? 'tt-cmd-' + active : undefined"
          autocomplete="off"
          autocapitalize="off"
          :spellcheck="false"
          :placeholder="
            locale.startsWith('zh') ? '输入命令…' : 'Type a command…'
          "
          @focus="$emit('focus')"
          @input="edit"
          @keydown="keydown"
          @blur="open = false"
        />
        <i v-if="!line" aria-hidden="true" class="block-caret" />
      </div>
    </div>
    <div class="keycaps">
      <button
        type="button"
        v-for="cmd in ['/upload', '/url', '/cp all', '/clear', '?']"
        :key="cmd"
        @click="send(cmd)"
      >
        [{{ cmd }}]
      </button>
    </div>
  </div>
</template>
