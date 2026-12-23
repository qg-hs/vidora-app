<template>
  <header class="desktopTitlebar" :class="{ macTitlebar: actualPlatform.isMac }">
    <nav v-if="!actualPlatform.isMac && groups.length" class="desktopMenus"
      :dir="menuDirection" :aria-label="translate('应用菜单')">
      <el-dropdown v-for="group in groups" :key="group.id" trigger="click" placement="bottom-start"
        :class="{ compactMenu: group.compact, regularMenu: !group.compact }" popperClass="desktopMenuPopper" @command="selectMenu">
        <button class="menuTrigger" type="button" :aria-label="group.label" aria-haspopup="menu">
          <icon-menu-2 v-if="group.compact" :size="17" aria-hidden="true" />
          <span v-else>{{ group.label }}</span>
        </button>
        <template #dropdown>
          <el-dropdown-menu :dir="menuDirection">
            <el-dropdown-item v-for="(item, index) in group.entries" :key="index" :disabled="item.enabled === false || item.heading"
              :class="{ menuHeading: item.heading, recentMenuEntry: item.indent }" :divided="item.divided" :command="item">
              <bdi>{{ item.label }}</bdi>
              <kbd v-if="item.shortcut" dir="ltr">Ctrl+{{ item.shortcut.toUpperCase() }}</kbd>
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </nav>
    <div class="dragRegion" data-tauri-drag-region aria-hidden="true" />
    <div
      v-if="!actualPlatform.isMac && showWindowControls"
      class="windowButtons"
      role="group"
      :aria-label="translate('窗口控制')">
      <button type="button" :title="translate('最小化窗口')" :aria-label="translate('最小化窗口')" @click="sendClick($event, 'minimize')">
        <IconMinus :size="16" aria-hidden="true" />
      </button>
      <button type="button" :title="maximizeLabel" :aria-label="maximizeLabel" @click="sendClick($event, 'toggleMaximize')">
        <IconSquares v-if="maximized" :size="15" aria-hidden="true" />
        <IconSquare v-else :size="15" aria-hidden="true" />
      </button>
      <button class="closeWindow" type="button" :title="translate('关闭窗口')" :aria-label="translate('关闭窗口')" @click="sendClick($event, 'close')">
        <IconX :size="17" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { IconMenu2, IconMinus, IconSquare, IconSquares, IconX } from "@tabler/icons-vue";
import { translate } from "@vidora/i18n/vue";
import { isTauri } from "@/lib/apiUrl";
import { actualPlatform } from "@/lib/platform";
import { readClipboardText } from "@/lib/clipboard";
import { ElMessage } from "element-plus";
import type { DesktopMenuItem } from "@vidora/server/desktop";

const props = withDefaults(defineProps<{ menus?: DesktopMenuItem[]; menuDirection?: "ltr" | "rtl"; showWindowControls?: boolean }>(), {
  menus: () => [], menuDirection: "ltr", showWindowControls: true,
});
const emit = defineEmits<{ menuAction: [action: string] }>();
type MenuEntry = DesktopMenuItem & { heading?: boolean; indent?: boolean; divided?: boolean };
const editableTarget = ref<HTMLElement>();
function entries(items: DesktopMenuItem[]): MenuEntry[] {
  const result: MenuEntry[] = [];
  let divided = false;
  for (const item of items) {
    if (item.divider) { divided = result.length > 0; continue; }
    if (item.items) {
      result.push({ ...item, heading: true, divided });
      result.push(...item.items.map(project => ({ ...project, indent: true })));
    } else result.push({ ...item, divided, enabled: item.role ? !!editableTarget.value?.isConnected : item.enabled });
    divided = false;
  }
  return result;
}
const groups = computed(() => {
  const regular = props.menus.map((group, index) => ({
    id: index, label: group.label, compact: false, entries: entries(group.items ?? []),
  }));
  if (!regular.length) return [];
  return [...regular, {
    id: -1, label: translate("应用菜单"), compact: true,
    entries: regular.flatMap((group, index): MenuEntry[] => [
      { label: group.label, heading: true, divided: index > 0 }, ...group.entries,
    ]),
  }];
});

function recordEditor(event: FocusEvent) {
  if (!(event.target instanceof HTMLElement) || event.target.closest(".desktopTitlebar, .desktopMenuPopper")) return;
  const target = event.target.closest<HTMLElement>('textarea, input:not([type]), input:is([type="text"], [type="search"], [type="password"], [type="url"], [type="email"], [type="tel"]), [contenteditable="true"]');
  editableTarget.value = target?.closest(".el-dialog, #app") ? target : undefined;
}

async function selectMenu(item: MenuEntry) {
  if (item.heading || item.enabled === false) return;
  if (item.action) { emit("menuAction", item.action); return; }
  const target = editableTarget.value;
  if (!target?.isConnected || target.closest("[inert]") || !item.role || !["undo", "redo", "cut", "copy", "paste", "selectAll"].includes(item.role)) return;
  target.focus({ preventScroll: true });
  if (document.activeElement !== target && !target.contains(document.activeElement)) return;
  if (item.role !== "paste") { document.execCommand(item.role); return; }
  try {
    const text = await readClipboardText();
    if (text && target.isConnected && (document.activeElement === target || target.contains(document.activeElement))) {
      document.execCommand("insertText", false, text);
    }
  } catch {
    ElMessage.error(translate("读取剪贴板失败"));
  }
}

type WindowAction = "state" | "minimize" | "toggleMaximize" | "close";
const maximized = ref(false);
const maximizeLabel = computed(() => maximized.value ? translate("还原窗口") : translate("最大化窗口"));

async function sendClick(event: MouseEvent, action: Exclude<WindowAction, "state">) {
  if (!event.isTrusted) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const window = getCurrentWindow();
  if (action === "minimize") await window.minimize();
  else if (action === "toggleMaximize") await window.toggleMaximize();
  else await window.close();
}

let unlistenResize: (() => void) | undefined;
onMounted(async () => {
  if (actualPlatform.isMac) return;
  document.addEventListener("focusin", recordEditor);
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const window = getCurrentWindow();
  maximized.value = await window.isMaximized();
  unlistenResize = await window.onResized(async () => { maximized.value = await window.isMaximized(); });
});
onBeforeUnmount(() => {
  unlistenResize?.();
  document.removeEventListener("focusin", recordEditor);
});
</script>

<style scoped lang="scss">
.desktopTitlebar {
  display: flex;
  height: var(--desktop-titlebar-height);
  direction: ltr;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);

  &.homeChrome { background: var(--home-window-background); }
  &.macTitlebar { padding-left: 88px; }

  .desktopMenus {
    display: flex;
    align-items: stretch;
    min-width: 0;
    padding-inline: 5px;

    .regularMenu { display: flex; min-width: 0; }
    .compactMenu { display: none; }

    .menuTrigger {
      display: flex;
      align-items: center;
      min-width: 0;
      padding: 0 8px;
      margin-block: 4px;
      border: 0;
      border-radius: var(--ui-radius-small);
      font-size: 12px;
      color: inherit;
      background: transparent;
      white-space: nowrap;

      span { overflow: hidden; text-overflow: ellipsis; }
      &:hover { background: var(--el-fill-color-light); }
      &[aria-expanded="true"] { background: var(--el-color-primary-light-9); color: var(--vidora-accent-text, var(--el-color-primary)); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -3px; }
    }

    @media (max-width: 760px) {
      .regularMenu { display: none; }
      .compactMenu { display: flex; }
    }
  }

  .dragRegion { flex: 1; min-width: 0; user-select: none; }

  .windowButtons {
    display: flex;
    flex-shrink: 0;

    button {
      display: grid;
      width: 46px;
      height: 100%;
      place-items: center;
      padding: 0;
      color: inherit;
      border: 0;
      background: transparent;
    }

    button:hover { background: var(--el-fill-color); }
    button:active { background: var(--el-fill-color-dark); }
    button:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -3px; }
    .closeWindow:hover, .closeWindow:active { color: white; background: #c42b1c; }
  }
}
</style>

<style lang="scss">
.desktopMenuPopper {
  max-width: calc(100vw - 16px);

  .el-dropdown-menu { max-height: min(65vh, 440px); overflow: auto; }
  .el-dropdown-menu__item { gap: 12px; font-size: 13px; min-height: 30px; }
  .el-dropdown-menu__item bdi { overflow: hidden; text-overflow: ellipsis; }
  .el-dropdown-menu__item.menuHeading { font-weight: 600; color: var(--el-text-color-secondary); }
  .el-dropdown-menu__item.recentMenuEntry { padding-inline-start: 28px; }
  kbd { margin-inline-start: auto; font: inherit; color: var(--el-text-color-secondary); }
}
</style>
