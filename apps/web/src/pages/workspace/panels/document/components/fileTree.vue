<template>
  <aside class="fileTree" aria-label="工作区文件">
    <header class="treeHeader" :class="{ dropTarget: dropTargetKey === 'root' }" @dragover.stop="dragOver($event, rootItem)" @dragleave="dragLeave" @drop.stop="dropFiles($event, rootItem)">
      <span class="treeTitle"><icon-folder :size="16" aria-hidden="true" />工作区文件</span>
      <span class="treeActions">
        <el-button text circle size="small" :disabled="!directory || creating || busy" aria-label="新建文件" title="在当前目录新建文件" @click="createEntry(false)">
          <icon-file-plus :size="15" aria-hidden="true" />
        </el-button>
        <el-button text circle size="small" :disabled="!directory || creating || busy" aria-label="新建文件夹" title="在当前目录新建文件夹" @click="createEntry(true)"><icon-folder-plus :size="15" /></el-button>
        <el-button text circle size="small" :disabled="!directory" aria-label="刷新文件树" title="刷新文件树" @click="refreshTree()">
          <icon-refresh :size="15" aria-hidden="true" />
        </el-button>
      </span>
    </header>
    <div class="treeTools">
      <el-input v-model="searchTerm" size="small" clearable placeholder="搜索文件与节点" aria-label="搜索工作区文件与节点" :prefixIcon="IconSearch" />
      <el-button text circle size="small" :disabled="!directory" aria-label="快速打开" title="快速打开" @click="emit('quickOpen'); props.params?.params.quickOpen?.()"><icon-file-search :size="15" /></el-button>
      <el-button text circle size="small" :disabled="!directory" aria-label="全文搜索" title="全文搜索" @click="emit('search'); props.params?.params.search?.()"><icon-search :size="15" /></el-button>
      <el-button text circle size="small" :disabled="!activeSelection" aria-label="定位当前标签" title="定位当前标签" @click="locateCurrent"><icon-focus-2 :size="15" /></el-button>
      <el-button text circle size="small" :aria-pressed="multiple" aria-label="勾选多个文件" title="多选" @click="toggleMultiple"><icon-list-check :size="15" /></el-button>
    </div>
    <div v-if="multiple && checkedItems.length" class="batchActions">
      <span>已选 {{ checkedItems.length }} 项</span>
      <el-button text size="small" :disabled="busy" @click="runChecked('copy')">复制</el-button>
      <el-button text size="small" :disabled="busy" @click="runChecked('cut')">剪切</el-button>
      <el-button text size="small" :disabled="busy" @click="runChecked('delete')">删除</el-button>
    </div>
    <el-alert v-if="loadError" class="loadError" :title="loadError" type="error" :closable="false" showIcon />
    <div ref="treeContent" v-loading="searching" class="treeContent" :class="{ dropTarget: dropTargetKey === 'root' }" role="tree" aria-label="工作区文件树" :aria-multiselectable="multiple" :aria-busy="searching || loadingKeys.size > 0" :aria-activedescendant="activeRowId" tabindex="0" @contextmenu.prevent="openBackgroundMenu" @keydown="onTreeKeydown" @pointerdown="locatingKey = undefined" @wheel.passive="locatingKey = undefined" @touchstart.passive="locatingKey = undefined" @scroll.passive="rememberTreeScroll"
      @dragover.stop="dragOver($event, rootItem)" @dragleave="dragLeave" @drop.stop="dropFiles($event, rootItem)">
      <div v-if="directory && !treeRows.length && !loadingKeys.size && !searching" class="emptyTree">{{ searchTerm.trim() ? '没有匹配的文件或节点' : '暂无文件' }}</div>
      <div class="treeRows" :style="{ height: `${treeVirtualizer.getTotalSize()}px` }">
        <div v-for="{ row, data, index, start } in visibleRows" :id="`${treeId}-${index}`" :key="row.item.key" class="treeRow" :class="{ current: currentKey === row.item.key, focused: focusedItem?.key === row.item.key, dropTarget: dropTargetKey === row.item.key }" :data-key="row.item.key"
          :style="{ transform: `translateY(${start}px)`, paddingLeft: `${(row.level - 1) * 16}px` }" role="treeitem" :aria-label="row.item.displayLabel || row.item.name" :aria-level="row.level" :aria-posinset="row.position" :aria-setsize="row.size"
          :aria-expanded="!row.item.isLeaf ? expandedSet.has(row.item.key) : undefined" :aria-selected="currentKey === row.item.key" :aria-checked="multiple && row.item.type !== 'node' ? checkedKeys.has(row.item.key) : undefined"
          :draggable="!busy && !creating && row.item.type !== 'node'"
          @dragstart.stop="startDrag($event, row.item)" @dragend.stop="clearDrag" @dragover.stop="dragOver($event, row.item)" @dragleave.stop="dragLeave" @drop.stop="dropFiles($event, row.item)"
          @click="clickRow(row.item)" @dblclick.stop="selectNode(row.item, false)" @contextmenu.stop.prevent="openMenu($event, row.item)">
          <span class="expandIcon" :class="{ expanded: expandedSet.has(row.item.key), loading: loadingKeys.has(row.item.key) }" aria-hidden="true" @click.stop="focusRow(row.item); toggleExpanded(row.item)">
            <icon-loader-2 v-if="loadingKeys.has(row.item.key)" :size="13" />
            <icon-chevron-right v-else-if="!row.item.isLeaf" :size="13" />
          </span>
          <el-checkbox v-if="multiple" :modelValue="checkedKeys.has(row.item.key)" :disabled="row.item.type === 'node'" :aria-label="`选择 ${row.item.displayLabel || row.item.name}`" :tabindex="-1" @click.stop @change="toggleChecked(row.item)" />
          <span class="fileItem" :class="{ cutItem: isCut(data) }" :title="itemTitle(data)" @dblclick.stop="selectNode(data, false)">
            <icon-folder-open v-if="data.nodeType === 'canvasGroup' && expandedSet.has(data.key)" :size="16" aria-hidden="true" />
            <icon-folder v-else-if="data.nodeType === 'canvasGroup'" :size="16" aria-hidden="true" />
            <component v-else-if="data.nodeId" :is="getNodeIcon(data.nodeType) ?? IconBox" :size="16" aria-hidden="true" />
            <img v-else-if="itemIcon(data)" class="fileIcon" :src="itemIcon(data)" :draggable="false" alt="" />
            <icon-vector v-else-if="data.type === 'canvas'" :size="16" aria-hidden="true" />
            <icon-folder-open v-else-if="data.type === 'directory' && expandedSet.has(data.key)" :size="16" aria-hidden="true" />
            <icon-folder v-else-if="data.type === 'directory'" :size="16" aria-hidden="true" />
            <icon-file v-else :size="16" aria-hidden="true" />
            <span class="fileName">{{ data.displayLabel || data.name }}<small v-if="searchTerm.trim()">{{ data.path }}</small></span>
            <small v-if="data.displayLabel && data.nodeId" class="nodeId" :title="data.nodeId">({{ data.nodeId.slice(0, 8) }}{{ data.nodeId.length > 8 ? '…' : '' }})</small>
          </span>
        </div>
      </div>
    </div>
    <el-dropdown ref="menu" trigger="contextmenu" virtualTriggering :virtualRef="menuAnchor" placement="bottom-start" :showArrow="false" @command="command => handleCommand(command)">
      <template #dropdown>
        <el-dropdown-menu v-if="menuItem" class="fileActionMenu" :aria-label="menuItem.name">
          <el-dropdown-item v-if="menuItem.type === 'node'" command="focusNode" :disabled="busy">在画布上聚焦</el-dropdown-item>
          <el-dropdown-item v-if="menuItem.type === 'file'" command="openWith" :disabled="busy">打开方式…</el-dropdown-item>
          <template v-if="menuItem.type !== 'node'">
            <el-dropdown-item command="newFile" :disabled="busy">新建文件…</el-dropdown-item>
            <el-dropdown-item command="newFolder" :disabled="busy">新建文件夹…</el-dropdown-item>
            <el-dropdown-item command="reveal" :disabled="busy">以资源管理器打开</el-dropdown-item>
            <el-dropdown-item command="copy" :disabled="busy || !menuItem.path" divided>复制</el-dropdown-item>
            <el-dropdown-item command="cut" :disabled="busy || !menuItem.path">剪切</el-dropdown-item>
            <el-dropdown-item command="paste" :disabled="busy || !clipboard?.items.length">粘贴</el-dropdown-item>
          </template>
          <el-dropdown-item command="copyPath" :divided="menuItem.type !== 'node'">{{ menuItem.type === 'node' ? "复制画布相对路径" : "复制路径（相对）" }}</el-dropdown-item>
          <el-dropdown-item command="copyAbsolutePath">{{ menuItem.type === 'node' ? "复制画布绝对路径" : "复制绝对路径" }}</el-dropdown-item>
          <el-dropdown-item v-if="menuItem.type !== 'node' && menuItem.path" command="rename" :disabled="busy" divided>重命名</el-dropdown-item>
          <el-dropdown-item v-if="menuItem.path && menuItem.nodeType !== 'canvasGroup'" command="delete" :disabled="busy" :divided="menuItem.type === 'node'" class="deleteAction">删除</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </aside>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, shallowRef, useId, watch, type Ref, type ShallowRef } from "vue";
import axios from "axios";
import type { IDockviewPanelProps } from "dockview-vue";
import type { DropdownInstance } from "element-plus";
import { ElMessage, ElMessageBox } from "element-plus";
import { defaultRangeExtractor, observeElementRect, useVirtualizer } from "@tanstack/vue-virtual";
import { IconBox, IconChevronRight, IconFile, IconFilePlus, IconFileSearch, IconFocus2, IconFolder, IconFolderOpen, IconFolderPlus, IconVector, IconListCheck, IconLoader2, IconRefresh, IconSearch } from "@tabler/icons-vue";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { settingsStorage } from "@/stores/settings";
import { writeClipboardText } from "@/lib/clipboard";
import { t, translate } from "@vidora/i18n/vue";
import { isCanvasFile } from "@/pages/workspace/canvasFile";
import { extensionCandidates, extensionIcon, listExtensions } from "../extensions";
import { getNodeIcon } from "../../canvas/loadNodeComponent";
import type { DocumentNode, DocumentNodeOptions } from "../../canvas/canvasFiles";

type CanvasNodeSelection = { canvasPath: string; nodeId: string; label: string };
type FileSelection = { filePath: string; label: string };
export type TreeSelection = CanvasNodeSelection | FileSelection;
export type FileTreeChanges = { paths?: string[]; canvasPaths?: string[]; root?: boolean; assets?: boolean; full?: boolean };
export type FileAction = "copy" | "rename" | "move" | "delete" | "reveal" | "create" | "mkdir" | "openWith";
export type FileTreeItem = {
  key: string;
  name: string;
  path: string;
  type: "file" | "directory" | "canvas" | "node";
  isLeaf?: boolean;
  nodeId?: string;
  nodeType?: string;
  parentKey?: string;
  displayLabel?: string;
  nodeLocations?: string[];
};
type TreeRow = { item: FileTreeItem; level: number; parentKey?: string; position: number; size: number };

const props = defineProps<{
  directory?: string;
  activeSelection?: TreeSelection;
  params?: IDockviewPanelProps<{
    directory: string;
    revision?: number;
    changes?: FileTreeChanges;
    selection: ShallowRef<TreeSelection | undefined>;
    fileToLocate?: ShallowRef<FileTreeItem | undefined>;
    active?: Readonly<Ref<boolean>>;
    viewportRevision?: Readonly<Ref<number>>;
    open: (selection: TreeSelection, preview?: boolean) => void;
    quickOpen?: () => void;
    search?: () => void;
    readNodes: (directory: string, options?: DocumentNodeOptions) => Promise<DocumentNode[]>;
    focusNode: (directory: string, canvasPath: string, nodeId: string) => Promise<void>;
    executeFileAction: (action: FileAction, item: FileTreeItem, target?: string) => Promise<void>;
  }>;
}>();
const emit = defineEmits<{ selectNode: [selection: TreeSelection]; open: [selection: TreeSelection, preview?: boolean]; quickOpen: []; search: [] }>();
const directory = computed(() => props.directory ?? props.params?.params.directory);
const activeSelection = computed(() => props.activeSelection ?? props.params?.params.selection.value);
const treeContent = ref<HTMLDivElement>();
let treeScrollTop = 0;
let restoreTreeScroll = false;
watch(() => props.params?.params.active?.value, active => { if (active === false) restoreTreeScroll = true; }, { flush: "sync" });
function rememberTreeScroll() {
  if (!restoreTreeScroll && treeContent.value?.clientHeight && props.params?.params.active?.value !== false) {
    treeScrollTop = treeContent.value.scrollTop;
  }
}
const treeId = useId();
const treeVersion = ref(0);
const loadError = ref("");
const childrenByKey = shallowReactive(new Map<string, FileTreeItem[]>());
const loadingKeys = shallowReactive(new Set<string>());
const pendingLoads = new Map<string, Promise<void>>();
const staleKeys = new Set<string>();
const currentKey = ref<string>();
const menu = ref<DropdownInstance>();
const menuAnchor = shallowRef({ getBoundingClientRect: () => new DOMRect() });
const menuItem = shallowRef<FileTreeItem>();
const focusedItem = shallowRef<FileTreeItem>();
const clipboard = shallowRef<{ directory: string; items: FileTreeItem[]; cut: boolean }>();
const dragged = shallowRef<typeof clipboard.value>();
const draggedKey = ref<string>();
const dropTargetKey = ref<string>();
const treeDragType = "application/x-vidora-file-tree";
let expandTimer: ReturnType<typeof setTimeout> | undefined;
const multiple = ref(false);
const checkedItems = shallowRef<FileTreeItem[]>([]);
const expandedKeys = ref<string[]>([]);
const searchTerm = ref("");
const searchResults = shallowRef<FileTreeItem[]>([]);
const searching = ref(false);
const searchChanges = ref(0);
let searchAgain = false;
let searchRevision = 0;
let locatingKey: string | undefined;
let locatedFileKey: string | undefined;
const assetNodes = new Map<AbortSignal, Promise<Map<string, DocumentNode[]>>>();
let treeController = new AbortController();
const busy = ref(false);
const rootItem = computed<FileTreeItem>(() => ({ key: "root", name: directory.value?.split(/[\\/]/).filter(Boolean).at(-1) ?? translate("工作区"), path: "", type: "directory" }));
const expandedSet = computed(() => new Set(expandedKeys.value));
const checkedKeys = computed(() => new Set(checkedItems.value.map(item => item.key)));
const treeRows = computed<TreeRow[]>(() => {
  if (searchTerm.value.trim()) return searchResults.value.map((item, index, items) => ({ item, level: 1, position: index + 1, size: items.length }));
  const rows: TreeRow[] = [];
  const append = (items: FileTreeItem[], level: number, parentKey?: string) => {
    items.forEach((item, index) => {
      rows.push({ item, level, parentKey, position: index + 1, size: items.length });
      if (expandedSet.value.has(item.key)) append(childrenByKey.get(item.key) ?? [], level + 1, item.key);
    });
  };
  append(childrenByKey.get("root") ?? [], 1);
  return rows;
});
const rowIndexes = computed(() => new Map(treeRows.value.map((row, index) => [row.item.key, index])));
// ACT: 数据与展开状态完整保留，只挂载可见行和少量缓冲；目录仍按需读取。
const treeVirtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>(computed(() => {
  const sourceIndex = rowIndexes.value.get(draggedKey.value ?? "");
  return {
    count: treeRows.value.length,
    getScrollElement: () => treeContent.value ?? null,
    getItemKey: (index: number) => treeRows.value[index]!.item.key,
    estimateSize: () => 28,
    overscan: 6,
    observeElementRect(instance, onChange) {
      const stopObserver = observeElementRect(instance, rect => {
        if (rect.width && rect.height) onChange(rect);
      });
      // KeepAlive 移出 DOM 时保留最后一次非零尺寸，外层完成恢复布局后直接测量，不等滚动。
      const stopLayout = watch(() => props.params?.params.viewportRevision?.value, () => {
        const element = instance.scrollElement;
        if (!element?.offsetWidth || !element.offsetHeight) return;
        onChange({ width: element.offsetWidth, height: element.offsetHeight });
        if (restoreTreeScroll) {
          restoreTreeScroll = false;
          if (element.scrollTop !== treeScrollTop) instance.scrollToOffset(treeScrollTop);
        }
      }, { flush: "post" });
      return () => { stopObserver?.(); stopLayout(); };
    },
    rangeExtractor: range => {
      const indexes = defaultRangeExtractor(range);
      // 保留拖拽源行，避免滚出视口时 DOM 被回收而取消原生拖拽。
      if (sourceIndex !== undefined && !indexes.includes(sourceIndex)) indexes.push(sourceIndex);
      return indexes.sort((left, right) => left - right);
    },
    useAnimationFrameWithResizeObserver: true,
  };
}));
const visibleRows = computed(() => treeVirtualizer.value.getVirtualItems().map(item => ({ row: treeRows.value[item.index]!, data: treeRows.value[item.index]!.item, index: item.index, start: item.start })));
const activeRowId = computed(() => {
  const row = visibleRows.value.find(({ row }) => row.item.key === focusedItem.value?.key);
  return row ? `${treeId}-${row.index}` : undefined;
});

function pathIdentity(path: string) {
  const normalized = path.replaceAll("\\", "/").replace(/\/+$/, "");
  return /^(?:[a-z]:[\\/]|\\\\|\/\/)/i.test(directory.value ?? "") ? normalized.toLowerCase() : normalized;
}
function storageKey(workspaceDirectory = directory.value ?? "") {
  const normalized = workspaceDirectory.replaceAll("\\", "/").replace(/\/+$/, "");
  return `vidora:documentTree:${/^(?:[a-z]:[\\/]|\\\\|\/\/)/i.test(workspaceDirectory) ? normalized.toLowerCase() : normalized}`;
}
function persistTreeState(workspaceDirectory = directory.value) {
  if (!workspaceDirectory) return;
  try { settingsStorage.setItem(storageKey(workspaceDirectory), JSON.stringify({ expandedKeys: expandedKeys.value })); }
  catch { ElMessage.warning("无法保存文件树展开状态"); }
}
function loadTreeState() {
  expandedKeys.value = [];
  if (!directory.value) return;
  try {
    const state = JSON.parse(settingsStorage.getItem(storageKey()) ?? "{}");
    if (Array.isArray(state.expandedKeys)) expandedKeys.value = state.expandedKeys.filter((key: unknown) => typeof key === "string");
  } catch { /* 无效的本地状态不影响文件读取。 */ }
}
function expandNode(item: FileTreeItem) {
  if (searchTerm.value.trim() || item.isLeaf) return;
  if (!expandedSet.value.has(item.key)) { expandedKeys.value.push(item.key); persistTreeState(); }
  void loadChildren(item);
}
function collapseNode(item: FileTreeItem) {
  if (searchTerm.value.trim()) return;
  expandedKeys.value = expandedKeys.value.filter(key => {
    try { const path = JSON.parse(key)[1] as string; return key !== item.key && !path.startsWith(`${item.path}/`); }
    catch { return false; }
  });
  persistTreeState();
}
function relocateExpansion(source: string, target?: string) {
  const identity = pathIdentity(source);
  expandedKeys.value = expandedKeys.value.flatMap(key => {
    try {
      const parts = JSON.parse(key) as string[];
      const path = parts[1]!;
      if (pathIdentity(path) !== identity && !pathIdentity(path).startsWith(`${identity}/`)) return [key];
      if (!target) return [];
      parts[1] = target + path.slice(source.length);
      return [JSON.stringify(parts)];
    } catch { return []; }
  });
  persistTreeState();
}
function toggleChecked(item: FileTreeItem) {
  focusRow(item);
  if (!item.path || item.type === "node") return;
  checkedItems.value = checkedKeys.value.has(item.key) ? checkedItems.value.filter(entry => entry.key !== item.key) : [...checkedItems.value, item];
}
function toggleMultiple() { multiple.value = !multiple.value; checkedItems.value = []; }
function currentItem() {
  const index = rowIndexes.value.get(focusedItem.value?.key ?? currentKey.value ?? "");
  return index === undefined ? rootItem.value : treeRows.value[index]!.item;
}
function focusRow(item: FileTreeItem, scroll = false) {
  if (locatedFileKey !== item.key) locatedFileKey = undefined;
  focusedItem.value = item;
  currentKey.value = item.key;
  treeContent.value?.focus({ preventScroll: true });
  const index = rowIndexes.value.get(item.key);
  if (scroll && index !== undefined) treeVirtualizer.value.scrollToIndex(index, { align: "auto" });
}
function toggleExpanded(item: FileTreeItem) {
  if (item.isLeaf || searchTerm.value.trim()) return;
  if (expandedSet.value.has(item.key)) collapseNode(item);
  else expandNode(item);
}
function clickRow(item: FileTreeItem) {
  focusRow(item);
  toggleExpanded(item);
  selectNode(item, true);
}
function selectedItems(item: FileTreeItem) {
  const items = multiple.value && checkedItems.value.length && (!item.path || checkedItems.value.some(checked => checked.key === item.key)) ? checkedItems.value : [item];
  return items.filter(candidate => candidate.path && candidate.type !== "node" && !items.some(parent => parent !== candidate
    && parent.type === "directory" && pathIdentity(candidate.path).startsWith(`${pathIdentity(parent.path)}/`)));
}
function clearDropTarget() {
  clearTimeout(expandTimer);
  expandTimer = undefined;
  dropTargetKey.value = undefined;
}
function clearDrag() { dragged.value = undefined; draggedKey.value = undefined; clearDropTarget(); }
function startDrag(event: DragEvent, item: FileTreeItem) {
  clearDrag();
  if (!directory.value || busy.value || creating.value || item.type === "node" || !event.dataTransfer) { event.preventDefault(); return; }
  const items = selectedItems(item);
  if (!items.length) { event.preventDefault(); return; }
  locatingKey = undefined;
  menu.value?.handleClose();
  // 使用路径快照，避免拖拽期间选中项或目录展开发生变化。
  dragged.value = { directory: directory.value, items: items.map(entry => ({ ...entry })), cut: true };
  draggedKey.value = item.key;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData(treeDragType, treeId);
}
function canDrop(item: FileTreeItem) {
  const source = dragged.value;
  if (!source || source.directory !== directory.value || busy.value || creating.value || item.type !== "directory") return false;
  const destination = pathIdentity(item.path);
  return source.items.every(entry => entry.type !== "directory" || (destination !== pathIdentity(entry.path) && !destination.startsWith(`${pathIdentity(entry.path)}/`)))
    && source.items.some(entry => pathIdentity(parentPath(entry.path)) !== destination);
}
function dragOver(event: DragEvent, item: FileTreeItem) {
  if (!event.dataTransfer?.types.includes(treeDragType) || !canDrop(item)) {
    clearDropTarget();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
    return;
  }
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  if (dropTargetKey.value === item.key) return;
  clearDropTarget();
  dropTargetKey.value = item.key;
  if (item.path && !expandedSet.value.has(item.key)) expandTimer = setTimeout(() => expandNode(item), 650);
}
function dragLeave(event: DragEvent) {
  if (event.currentTarget instanceof Element && event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
  clearDropTarget();
}
async function dropFiles(event: DragEvent, item: FileTreeItem) {
  if (!event.dataTransfer?.types.includes(treeDragType)) return;
  event.preventDefault();
  const source = event.dataTransfer.getData(treeDragType) === treeId && canDrop(item) ? dragged.value : undefined;
  clearDrag();
  if (!source) return;
  await handleCommand("paste", item, source);
}
function runChecked(command: string) { menuItem.value = rootItem.value; void handleCommand(command); }
function isCut(item: FileTreeItem) { return clipboard.value?.cut && clipboard.value.items.some(source => pathIdentity(source.path) === pathIdentity(item.path)); }

function itemIcon(item: FileTreeItem) {
  if (!directory.value || item.type !== "file") return;
  return extensionIcon({ kind: "file", directory: directory.value, path: item.path, label: item.name });
}
function itemTitle(item: FileTreeItem) {
  return item.displayLabel ? `${item.displayLabel}\nID: ${item.nodeId}\n${item.path}\n${item.nodeLocations?.join("\n") ?? ""}`
    : item.type === "node" ? `${item.name}\nID: ${item.nodeId}\n${item.path}` : searchTerm.value.trim() ? item.path : item.name;
}
onMounted(() => { void listExtensions().catch(showActionError); });

async function openMenu(event: Event, item: FileTreeItem) {
  event.preventDefault();
  event.stopPropagation();
  menu.value?.handleClose();
  menuItem.value = item;
  focusRow(item);
  const target = event instanceof KeyboardEvent ? document.getElementById(`${treeId}-${rowIndexes.value.get(item.key)}`) ?? treeContent.value
    : event.target instanceof Element ? event.target.closest<HTMLElement>(".treeRow, .treeContent") : undefined;
  const rect = event instanceof MouseEvent ? new DOMRect(event.clientX, event.clientY, 0, 0) : target?.getBoundingClientRect() ?? new DOMRect();
  menuAnchor.value = { getBoundingClientRect: () => rect };
  await nextTick();
  menu.value?.handleOpen();
}

function openBackgroundMenu(event: MouseEvent) {
  if (directory.value) void openMenu(event, rootItem.value);
}

function onTreeKeydown(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLElement) || event.target.closest("input, textarea, [contenteditable='true']")) return;
  locatingKey = undefined;
  const item = currentItem();
  const index = rowIndexes.value.get(item.key) ?? -1;
  if (!event.ctrlKey && !event.metaKey && !event.altKey && ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End", "Enter", " "].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    let target: TreeRow | undefined;
    if (event.key === "ArrowDown") target = treeRows.value[Math.min(index + 1, treeRows.value.length - 1)];
    else if (event.key === "ArrowUp") target = treeRows.value[Math.max(0, index - 1)];
    else if (event.key === "Home") target = treeRows.value[0];
    else if (event.key === "End") target = treeRows.value.at(-1);
    else if (event.key === "ArrowRight" && !item.isLeaf && !searchTerm.value.trim()) {
      if (!expandedSet.value.has(item.key)) expandNode(item);
      else if (treeRows.value[index + 1]?.parentKey === item.key) target = treeRows.value[index + 1];
    } else if (event.key === "ArrowLeft" && !searchTerm.value.trim()) {
      if (expandedSet.value.has(item.key)) collapseNode(item);
      else { const parentIndex = rowIndexes.value.get(treeRows.value[index]?.parentKey ?? ""); if (parentIndex !== undefined) target = treeRows.value[parentIndex]; }
    } else if (item.path && event.key === "Enter") { toggleExpanded(item); selectNode(item, false); }
    else if (item.path && event.key === " ") { if (multiple.value) toggleChecked(item); else toggleExpanded(item); }
    if (target) focusRow(target.item, true);
    return;
  }
  if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
    void openMenu(event, item);
    return;
  }
  if (busy.value || creating.value) return;
  const modifier = (event.ctrlKey || event.metaKey) && !event.altKey;
  const command = modifier && event.key.toLowerCase() === "c" ? "copy"
    : modifier && event.key.toLowerCase() === "x" ? "cut"
    : modifier && event.key.toLowerCase() === "v" ? "paste"
    : !modifier && event.key === "F2" ? "rename"
    : !modifier && event.key === "Delete" ? "delete" : undefined;
  if (!command || (item.type === "node" && command !== "delete") || (!item.path && command !== "paste" && !checkedItems.value.length)) return;
  event.preventDefault();
  event.stopPropagation();
  menuItem.value = item;
  void handleCommand(command);
}

function parentPath(path: string) { return path.split(/[\\/]/).slice(0, -1).join("/"); }
function childPath(parent: string, name: string) { return parent ? `${parent}/${name}` : name; }

async function executeFileAction(action: FileAction, item: FileTreeItem, target?: string) {
  const execute = props.params?.params.executeFileAction;
  if (!execute) throw new Error("文件操作宿主尚未就绪，暂时无法操作文件，请稍后重试。");
  await execute(action, item, target);
}

function showActionError(error: unknown) {
  if (error === "cancel" || error === "close") return;
  const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
  ElMessage.error(message || (error instanceof Error ? error.message : "文件操作失败"));
}

async function handleCommand(command: string, item = menuItem.value, source = clipboard.value) {
  const currentDirectory = directory.value;
  menu.value?.handleClose();
  if (!item || !currentDirectory || busy.value || creating.value) return;
  if (command === "newFile" || command === "newFolder") return createEntry(command === "newFolder", item);
  busy.value = true;
  let changed = false;
  let completed = 0;
  let total = 1;
  try {
    if (command === "focusNode" && item.type === "node" && item.nodeId) {
      const focusNode = props.params?.params.focusNode;
      if (!focusNode) throw new Error("画布尚未就绪");
      await focusNode(currentDirectory, item.path, item.nodeId);
      return;
    }
    if (command === "copyPath" || command === "copyAbsolutePath") {
      const separator = currentDirectory.includes("\\") ? "\\" : "/";
      const absolutePath = item.path ? currentDirectory.replace(/[\\/]+$/, "") + separator + item.path.replace(/[\\/]/g, separator) : currentDirectory;
      await writeClipboardText(command === "copyPath" ? item.path || "." : absolutePath);
      return;
    }
    if (item.type === "node" && (command !== "delete" || item.nodeType === "canvasGroup")) return;
    if (command === "copy" || command === "cut") {
      const items = selectedItems(item);
      if (items.length) clipboard.value = { directory: currentDirectory, items: items.map(item => ({ ...item })), cut: command === "cut" };
      return;
    }
    if (command === "paste") {
      if (!source || source.directory !== currentDirectory) return;
      const usingClipboard = source === clipboard.value;
      const destination = item.type === "directory" ? item.path : parentPath(item.path);
      const { entries } = await useWorkspaceFiles(currentDirectory).list(destination);
      const names = new Set(entries.map(entry => pathIdentity(entry.name)));
      total = source.items.length;
      // ACT: 批量文件操作逐项协调，已完成项保留；错误明确报告进度，剩余剪切项可继续粘贴。
      for (const entry of [...source.items]) {
        if (currentDirectory !== directory.value) throw new Error("工作目录已切换");
        const from = pathIdentity(entry.path);
        const to = pathIdentity(destination);
        if (entry.type === "directory" && (to === from || to.startsWith(`${from}/`))) throw new Error("不能将文件夹粘贴到自身或其子目录");
        let name = entry.name;
        if (!source.cut) {
          const dot = entry.type === "directory" ? -1 : name.lastIndexOf(".");
          const stem = dot > 0 ? name.slice(0, dot) : name;
          const suffix = dot > 0 ? name.slice(dot) : "";
          for (let index = 1; names.has(pathIdentity(name)); index++) name = `${stem} 副本${index === 1 ? "" : ` ${index}`}${suffix}`;
        }
        const target = childPath(destination, name);
        if (!source.cut || pathIdentity(target) !== from) {
          await executeFileAction(source.cut ? "move" : "copy", entry, target);
          if (currentDirectory !== directory.value) throw new Error("工作目录已切换");
          if (source.cut) relocateExpansion(entry.path, target);
          changed = true;
        }
        names.add(pathIdentity(name));
        completed++;
        if (source.cut && usingClipboard) clipboard.value = { ...source, items: source.items.filter(candidate => candidate !== entry) };
        if (source.cut) source.items = source.items.filter(candidate => candidate !== entry);
      }
      if (source.cut && usingClipboard) clipboard.value = undefined;
    } else if (command === "rename" && item.path) {
      const { value } = await ElMessageBox.prompt("名称", "重命名", {
        inputValue: item.name,
        inputValidator: value => !!value?.trim() && !/[\\/\0]/.test(value) && ![".", ".."].includes(value.trim()) || "请输入有效名称，不能包含斜杠",
        confirmButtonText: "保存", cancelButtonText: "取消",
      });
      if (value.trim() === item.name || currentDirectory !== directory.value) return;
      const target = childPath(parentPath(item.path), value.trim());
      await executeFileAction("rename", item, target);
      relocateExpansion(item.path, target);
      changed = true;
      completed++;
      clipboard.value = undefined;
    } else if (command === "delete") {
      const items = item.type === "node" ? [item] : selectedItems(item);
      if (!items.length) return;
      total = items.length;
      const detail = item.type === "node" ? t`该节点会从画布中删除。` : items.some(item => item.type === "directory" || item.type === "canvas") ? t`所选文件夹的全部内容、画布的全部节点会一并删除。` : "";
      await ElMessageBox.confirm(`删除${items.length === 1 ? `“${items[0]!.name}”` : `这 ${items.length} 项`}？${detail}此操作不可恢复。`, item.type === "node" ? "删除节点" : "删除文件", { type: "warning", confirmButtonText: "删除", cancelButtonText: "取消", closeOnClickModal: false });
      if (currentDirectory !== directory.value) return;
      for (const entry of items) {
        if (currentDirectory !== directory.value) throw new Error("工作目录已切换");
        await executeFileAction("delete", entry);
        if (entry.type !== "node" && directory.value === currentDirectory) relocateExpansion(entry.path);
        completed++;
        changed = true;
      }
      clipboard.value = undefined;
    } else if (command === "reveal" || command === "openWith") {
      await executeFileAction(command, item);
      return;
    } else return;
    if (total > 1) ElMessage.success(`已完成 ${completed} / ${total} 项`);
  } catch (error) {
    if (total > 1 && error !== "cancel" && error !== "close") {
      const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : error instanceof Error ? error.message : translate("文件操作失败");
      ElMessage.error(`已完成 ${completed} / ${total} 项，剩余未执行：${message}`);
    } else showActionError(error);
  } finally { busy.value = false; if (changed && currentDirectory === directory.value) refreshTree(); }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function canvasItems(canvas: Record<string, unknown>, path: string): FileTreeItem[] {
  if (!Array.isArray(canvas.nodes)) return [];
  const items = canvas.nodes.flatMap((node): FileTreeItem[] => {
    if (!isRecord(node) || typeof node.id !== "string" || !node.id || !isRecord(node.data)) return [];
    return [{
      key: JSON.stringify(["node", path, node.id]),
      name: typeof node.data.label === "string" && node.data.label.trim() ? node.data.label : node.id,
      path,
      type: "node",
      nodeId: node.id,
      nodeType: typeof node.type === "string" ? node.type : undefined,
      parentKey: typeof node.parentNode === "string" ? JSON.stringify(["node", path, node.parentNode]) : undefined,
      isLeaf: node.type !== "canvasGroup",
    }];
  }).sort((left, right) => Number(left.isLeaf) - Number(right.isLeaf) || left.name.localeCompare(right.name, "zh-CN", { numeric: true }));
  const byKey = new Map(items.map(item => [item.key, item]));
  for (const item of items) if (byKey.get(item.parentKey ?? "")?.nodeType !== "canvasGroup") item.parentKey = undefined;
  const visited = new Set<string>();
  for (const item of items) {
    const ancestors = new Set<string>();
    let current: FileTreeItem | undefined = item;
    while (current && !visited.has(current.key)) {
      ancestors.add(current.key);
      if (current.parentKey && ancestors.has(current.parentKey)) current.parentKey = undefined;
      current = byKey.get(current.parentKey ?? "");
    }
    for (const key of ancestors) visited.add(key);
  }
  return items;
}

function fileExtension(item: FileTreeItem) {
  if (item.type === "canvas") return "json";
  const index = item.name.lastIndexOf(".");
  return index > 0 ? item.name.slice(index + 1).toLowerCase() : "";
}

function selectNode(item: FileTreeItem, preview = false) {
  focusedItem.value = item;
  if (searchTerm.value.trim() && (item.type === "directory" || item.type === "canvas" || item.nodeType === "canvasGroup")) { locateItem(item); return; }
  if (item.nodeType === "canvasGroup") return;
  const selection: TreeSelection | undefined = item.type === "node" && item.nodeId
    ? { canvasPath: item.path, nodeId: item.nodeId, label: item.name }
    : item.type === "file" ? { filePath: item.path, label: item.name } : undefined;
  if (!selection) return;
  emit("selectNode", selection);
  emit("open", selection, preview);
  props.params?.params.open(selection, preview);
}

function syncCurrentSelection() {
  const selection = activeSelection.value;
  const key = locatingKey ?? locatedFileKey ?? (!selection ? undefined : "nodeId" in selection
    ? JSON.stringify(["node", selection.canvasPath, selection.nodeId])
    : JSON.stringify(["file", selection.filePath]));
  currentKey.value = key;
  if (locatingKey) {
    const index = rowIndexes.value.get(locatingKey);
    if (index !== undefined) {
      focusRow(treeRows.value[index]!.item);
      treeVirtualizer.value.scrollToIndex(index, { align: "center" });
      if (!loadingKeys.size) locatingKey = undefined;
    }
  }
}
watch([activeSelection, treeRows, () => loadingKeys.size], syncCurrentSelection, { immediate: true, flush: "post" });
watch(activeSelection, () => { locatedFileKey = undefined; focusedItem.value = undefined; });

function refreshTree(reset = false) {
  treeController.abort();
  treeController = new AbortController();
  assetNodes.clear();
  treeVersion.value++;
  pendingLoads.clear();
  loadingKeys.clear();
  loadError.value = "";
  staleKeys.clear();
  if (reset) {
    clearDrag();
    checkedItems.value = [];
    childrenByKey.clear();
  } else {
    // 缓存保留用于显示，但手动刷新时已展开的目录和画布都要重新读取。
    for (const key of childrenByKey.keys()) if (key === "root" || !key.startsWith('["node",')) staleKeys.add(key);
  }
  if (directory.value) void loadChildren(rootItem.value);
}

function refreshBranches({ paths = [], canvasPaths = [], root, assets }: FileTreeChanges) {
  const branches = new Map<string, FileTreeItem>();
  const add = (item: FileTreeItem) => branches.set(item.key, item);
  function findParent(path: string) {
    let parent = rootItem.value;
    for (const name of path.split("/").slice(0, -1)) {
      const child = childrenByKey.get(parent.key)?.find(item => item.type === "directory" && pathIdentity(item.name) === pathIdentity(name));
      if (!child) break;
      parent = child;
    }
    return parent;
  }
  if (root) add(rootItem.value);
  for (const path of paths) {
    const parent = findParent(path);
    add(parent);
    // 磁盘写入也可能改了已展开的画布 JSON；先刷新父目录，再由父项确认画布仍存在。
    if (!/\.json$/i.test(path)) continue;
    const canvas = childrenByKey.get(parent.key)?.find(item => item.type === "canvas" && pathIdentity(item.path) === pathIdentity(path));
    if (canvas) staleKeys.add(canvas.key);
  }
  for (const path of canvasPaths) {
    const parent = findParent(path);
    add(childrenByKey.get(parent.key)?.find(item => item.type === "canvas" && pathIdentity(item.path) === pathIdentity(path)) ?? parent);
  }
  const assetDirectory = childrenByKey.get("root")?.find(item => item.type === "directory" && pathIdentity(item.path) === pathIdentity("assets"));
  if (assets) {
    // 旧插件只通知有素材变化，兼容刷新素材目录及当前展开的分支。
    function addAssetBranch(item: FileTreeItem) {
      add(item);
      for (const child of childrenByKey.get(item.key) ?? []) if (child.type === "directory" && expandedSet.value.has(child.key)) addAssetBranch(child);
    }
    if (assetDirectory) addAssetBranch(assetDirectory);
    else add(rootItem.value);
  }
  const canvasFilesChanged = paths.some(path => /\.json$/i.test(path) && !pathIdentity(path).startsWith("assets/"));
  if (canvasPaths.length || canvasFilesChanged) {
    const signal = treeController.signal;
    const currentDirectory = directory.value;
    if (!canvasFilesChanged && assetDirectory && expandedSet.value.has(assetDirectory.key) && currentDirectory && assetNodes.has(signal)) {
      // 实时节点变动的画布已知，只更新对应归属；不要为每次节点事件扫描整个项目。
      void readNodeIndex(currentDirectory, signal, canvasPaths).catch(() => {});
    } else assetNodes.delete(signal);
    if (assetDirectory) add(assetDirectory);
  }
  for (const item of branches.values()) {
    staleKeys.add(item.key);
    if (item.key === "root" || expandedSet.value.has(item.key)) void loadChildren(item);
  }
  if (searchTerm.value.trim()) {
    if (searching.value) searchAgain = true;
    else searchChanges.value++;
  }
}

function locateItem(item: FileTreeItem, fromLink = false) {
  restoreTreeScroll = false;
  const parts = item.path.split("/");
  const keys = parts.slice(0, -1).map((_part, index) => JSON.stringify(["directory", parts.slice(0, index + 1).join("/")]));
  if (item.type === "node") keys.push(JSON.stringify(["canvas", item.path]));
  if (item.type === "directory" || (!fromLink && item.type === "canvas") || item.nodeType === "canvasGroup") keys.push(item.key);
  expandedKeys.value = [...new Set([...expandedKeys.value, ...keys])];
  locatingKey = item.key;
  searchTerm.value = "";
  persistTreeState();
  if (fromLink) {
    locatedFileKey = item.key;
    refreshBranches({ paths: [item.path] });
    syncCurrentSelection();
  } else refreshTree();
}
function locateCurrent() {
  const selection = activeSelection.value;
  if (!selection) return;
  locateItem("nodeId" in selection
    ? { key: JSON.stringify(["node", selection.canvasPath, selection.nodeId]), path: selection.canvasPath, name: selection.label, type: "node", nodeId: selection.nodeId }
    : { key: JSON.stringify(["file", selection.filePath]), path: selection.filePath, name: selection.label, type: "file" });
}

const creating = ref(false);

async function createEntry(folder: boolean, item = currentItem()) {
  const currentDirectory = directory.value;
  if (!currentDirectory || creating.value || busy.value) return;
  const destination = item.type === "directory" ? item.path : parentPath(item.path);
  let value: string;
  try {
    ({ value } = await ElMessageBox.prompt(`在“${destination || "工作区根目录"}”中新建${folder ? "文件夹" : "文件"}`, folder ? "新建文件夹" : "新建文件", {
      inputValue: folder ? "新建文件夹" : "文档.md",
      inputValidator: name => !!name?.trim() && !/[\\/\0]/.test(name) && ![".", ".."].includes(name.trim()) || "请输入有效名称，不能包含斜杠",
      confirmButtonText: "创建",
      cancelButtonText: "取消",
    }));
  } catch {
    return;
  }
  const name = value.trim();
  const path = childPath(destination, name);
  if (currentDirectory !== directory.value) return;
  creating.value = true;
  try {
    const entry: FileTreeItem = { key: JSON.stringify([folder ? "directory" : "file", path]), name, path, type: folder ? "directory" : "file", isLeaf: !folder };
    await executeFileAction(folder ? "mkdir" : "create", entry);
    if (currentDirectory === directory.value) {
      locateItem(entry);
      if (!folder && (await extensionCandidates({ kind: "file", directory: currentDirectory, path, label: name })).length) selectNode(entry);
    }
  } catch (error) {
    const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
    ElMessage.error(message || (error instanceof Error ? error.message : "创建文件失败"));
  } finally {
    creating.value = false;
  }
}

watch(directory, () => { clipboard.value = undefined; focusedItem.value = undefined; locatingKey = undefined; locatedFileKey = undefined; menu.value?.handleClose(); loadTreeState(); refreshTree(true); }, { flush: "sync", immediate: true });
watch(() => props.params?.params.fileToLocate?.value, item => { if (item) locateItem(item, true); }, { flush: "post", immediate: true });
watch(() => props.params?.params.revision, () => {
  const changes = props.params?.params.changes;
  if (changes && !changes.full) refreshBranches(changes);
  else refreshTree();
});
onBeforeUnmount(() => { clearDrag(); treeVersion.value++; searchRevision++; treeController.abort(); assetNodes.clear(); menu.value?.handleClose(); });

async function readCanvasItems(currentDirectory: string, path: string, signal: AbortSignal) {
  signal.throwIfAborted();
  if (props.params?.params.readNodes) {
    const nodes = await props.params.params.readNodes(currentDirectory, { canvasPath: path, includeGroups: true, signal });
    return canvasItems({ nodes: nodes.map(node => ({ id: node.nodeId, type: node.nodeType, parentNode: node.parentNode, data: { label: node.label } })) }, path);
  }
  const canvas = await useWorkspaceFiles(currentDirectory).readJson(path, signal);
  if (!isRecord(canvas) || canvas.vidoraCanvas !== true || !Array.isArray(canvas.nodes)) throw new Error("不是有效的画布文件");
  return canvasItems(canvas, path);
}

function readNodeIndex(currentDirectory: string, signal: AbortSignal, canvasPaths: string[] = []) {
  signal.throwIfAborted();
  const cached = assetNodes.get(signal);
  if (cached && !canvasPaths.length) return cached;
  const readNodes = props.params?.params.readNodes;
  const onError: NonNullable<DocumentNodeOptions["onError"]> = (path, error) => {
    if (!signal.aborted && currentDirectory === directory.value) loadError.value = `无法读取“${path}”的节点，其余文件仍可使用：${error instanceof Error ? error.message : "请检查文件"}`;
  };
  // ACT: 首次读素材归属、手动刷新才重新建立完整索引；实时事件复用其余画布的数据。
  const source = cached && readNodes ? cached.then(async index => {
    signal.throwIfAborted();
    const changed = new Set(canvasPaths.map(pathIdentity));
    const updated = await Promise.all(canvasPaths.map(canvasPath => readNodes(currentDirectory, { canvasPath, signal, onError })));
    return [...index.values()].flat().filter(node => !changed.has(pathIdentity(node.canvasPath))).concat(updated.flat());
  }) : readNodes?.(currentDirectory, { signal, onError }) ?? Promise.resolve([]);
  const pending = source.then(nodes => {
    const index = new Map<string, DocumentNode[]>();
    for (const node of nodes) {
      const key = pathIdentity(node.nodeId);
      const entries = index.get(key);
      if (entries) entries.push(node);
      else index.set(key, [node]);
    }
    return index;
  }).catch(error => {
    if (assetNodes.get(signal) === pending) assetNodes.delete(signal);
    throw error;
  });
  assetNodes.set(signal, pending);
  return pending;
}

function labelAsset(item: FileTreeItem, index: Map<string, DocumentNode[]>) {
  const nodes = item.type === "directory" ? index.get(pathIdentity(item.name)) : undefined;
  if (!nodes?.length) return item;
  const types = new Set(nodes.map(node => node.nodeType));
  return { ...item, displayLabel: [...new Set(nodes.map(node => node.label))].join(" / "), nodeId: item.name,
    nodeType: types.size === 1 ? nodes[0]!.nodeType : undefined,
    nodeLocations: nodes.map(node => `${node.label} · ${node.canvasPath}`) };
}

const treeNameCollator = new Intl.Collator("zh-CN", { numeric: true });
function sortTreeItems(items: FileTreeItem[]) {
  return items.sort((left, right) => Number(left.type !== "directory") - Number(right.type !== "directory")
    || fileExtension(left).localeCompare(fileExtension(right), "zh-CN") || treeNameCollator.compare(left.displayLabel || left.name, right.displayLabel || right.name));
}

async function readDirectory(currentDirectory: string, path: string, signal: AbortSignal, withAssetLabels = false) {
  const version = treeVersion.value;
  const files = useWorkspaceFiles(currentDirectory);
  signal.throwIfAborted();
  const { entries } = await files.list(path, signal);
  signal.throwIfAborted();
  if (version !== treeVersion.value || currentDirectory !== directory.value) return [];
  let nodeIndex: Map<string, DocumentNode[]> | undefined;
  if (withAssetLabels && pathIdentity(path) === pathIdentity("assets") && props.params?.params.readNodes) {
    try { nodeIndex = await readNodeIndex(currentDirectory, signal); }
    catch (error) {
      signal.throwIfAborted();
      if (currentDirectory === directory.value && version === treeVersion.value) loadError.value = `节点名称读取失败，暂时显示原目录名：${error instanceof Error ? error.message : "请刷新重试"}`;
    }
  }
  const items: FileTreeItem[] = [];
  let cursor = 0;
  // 固定四个读取任务，避免大目录一次创建、排队成千上万个 JSON 请求。
  await Promise.all(Array.from({ length: Math.min(4, entries.length) }, async () => {
    while (cursor < entries.length) {
      signal.throwIfAborted();
      const entry = entries[cursor++]!;
      const item: FileTreeItem = { ...entry, key: JSON.stringify([entry.type, entry.path]), isLeaf: entry.type === "file" || undefined };
      if (entry.type !== "file" || !entry.name.toLowerCase().endsWith(".json")) { items.push(nodeIndex ? labelAsset(item, nodeIndex) : item); continue; }
      try {
        const canvas = await isCanvasFile(files, entry.path, signal);
        if (canvas !== undefined) items.push(canvas ? { ...item, key: JSON.stringify(["canvas", entry.path]), type: "canvas", isLeaf: undefined } : item);
      } catch (error) {
        signal.throwIfAborted();
        items.push(item);
        if (version === treeVersion.value && currentDirectory === directory.value) loadError.value = `无法识别“${entry.path}”，其余文件仍可使用：${error instanceof Error ? error.message : "请检查文件"}`;
      }
    }
  }));
  return sortTreeItems(items);
}

watch([searchTerm, directory, treeVersion, searchChanges], ([term, currentDirectory], _previous, onCleanup) => {
  const revision = ++searchRevision;
  const query = term.trim().toLocaleLowerCase();
  focusedItem.value = undefined;
  treeVirtualizer.value.scrollToOffset(0);
  searchResults.value = [];
  searchAgain = false;
  checkedItems.value = [];
  searching.value = !!query && !!currentDirectory;
  if (!query || !currentDirectory) return;
  const controller = new AbortController();
  const timer = setTimeout(async () => {
    const results: FileTreeItem[] = [];
    const pending = [""];
    try {
      // ACT: 搜索按目录逐层读取完整文件名和节点名，不缓存内容；大工作区可改为服务端索引。
      for (let index = 0; index < pending.length; index++) {
        let items: FileTreeItem[];
        try { items = await readDirectory(currentDirectory, pending[index]!, controller.signal, true); }
        catch (error) {
          controller.signal.throwIfAborted();
          if (revision === searchRevision) loadError.value = `跳过无法读取的目录“${pending[index] || "工作区"}”：${error instanceof Error ? error.message : "请检查权限"}`;
          continue;
        }
        if (revision !== searchRevision) return;
        for (const item of items) {
          if (`${item.displayLabel ?? ""}\n${item.name}\n${item.path}`.toLocaleLowerCase().includes(query)) results.push({ ...item, isLeaf: true });
          if (item.type === "directory") pending.push(item.path);
          if (item.type === "canvas") {
            try {
              const nodes = await readCanvasItems(currentDirectory, item.path, controller.signal);
              if (revision !== searchRevision) return;
              results.push(...nodes.filter(node => `${node.name}\n${node.nodeId}\n${node.path}`.toLocaleLowerCase().includes(query)).map(node => ({ ...node, isLeaf: true })));
            } catch (error) {
              controller.signal.throwIfAborted();
              if (revision === searchRevision) loadError.value = `跳过无法读取的画布“${item.path}”：${error instanceof Error ? error.message : "请检查文件"}`;
            }
          }
        }
        searchResults.value = [...results];
      }
      void nextTick(syncCurrentSelection);
    } catch (error) { if (revision === searchRevision) loadError.value = error instanceof Error ? error.message : "搜索文件失败"; }
    finally {
      if (revision === searchRevision) {
        searching.value = false;
        if (searchAgain) searchChanges.value++;
      }
    }
  }, 200);
  onCleanup(() => { clearTimeout(timer); controller.abort(); assetNodes.delete(controller.signal); });
});

function dropBranch(key: string) {
  for (const item of childrenByKey.get(key) ?? []) if (!item.isLeaf) dropBranch(item.key);
  childrenByKey.delete(key);
  pendingLoads.delete(key);
  staleKeys.delete(key);
  loadingKeys.delete(key);
}

function loadChildren(item: FileTreeItem): Promise<void> {
  const currentDirectory = directory.value;
  const version = treeVersion.value;
  const signal = treeController.signal;
  const path = item.path;
  if (!currentDirectory || item.isLeaf || (childrenByKey.has(item.key) && !staleKeys.has(item.key))) return Promise.resolve();
  const pending = pendingLoads.get(item.key);
  if (pending) return pending;
  staleKeys.delete(item.key);
  loadError.value = "";
  loadingKeys.add(item.key);
  const task = Promise.resolve().then(async () => {
    try {
      let items = await (item.type === "canvas" ? readCanvasItems(currentDirectory, path, signal) : readDirectory(currentDirectory, path, signal));
      if (version !== treeVersion.value || currentDirectory !== directory.value || pendingLoads.get(item.key) !== task) return;
      const previous = childrenByKey.get(item.key);
      const isAssetDirectory = item.type === "directory" && pathIdentity(path) === pathIdentity("assets");
      if (item.type === "canvas") {
        for (const node of previous ?? []) if (!node.isLeaf) dropBranch(node.key);
        const byKey = new Map(items.map(node => [node.key, node]));
        for (const node of items) if (!node.isLeaf) childrenByKey.set(node.key, []);
        for (const node of items) if (node.parentKey) childrenByKey.get(node.parentKey)!.push(node);
        let parentKey = byKey.get(locatingKey ?? "")?.parentKey;
        while (parentKey) {
          if (!expandedSet.value.has(parentKey)) expandedKeys.value.push(parentKey);
          parentKey = byKey.get(parentKey)?.parentKey;
        }
        if (locatingKey && byKey.has(locatingKey)) persistTreeState();
        items = items.filter(node => !node.parentKey);
      } else {
        const nextKeys = new Set(items.map(child => child.key));
        const removed = (previous ?? []).filter(child => !nextKeys.has(child.key));
        for (const child of removed) if (!child.isLeaf) dropBranch(child.key);
        if (removed.length && checkedItems.value.length) {
          checkedItems.value = checkedItems.value.filter(checked => !removed.some(child => checked.key === child.key
            || child.type === "directory" && checked.path.startsWith(`${child.path}/`)));
        }
        // 没有目录结构变化时复用行，切回文档不会让虚拟列表重新计算整棵树。
        if (!isAssetDirectory && previous?.length === items.length && previous.every((child, index) => child.key === items[index]?.key)) items = previous;
      }
      childrenByKey.set(item.key, items);
      for (const child of items) if (expandedSet.value.has(child.key)) void loadChildren(child);
      if (isAssetDirectory && props.params?.params.readNodes) {
        // 目录先可操作，再异步补齐素材归属；只给当前这一版列表打标签。
        const index = readNodeIndex(currentDirectory, signal);
        void index.then(nodes => {
          if (signal.aborted || assetNodes.get(signal) !== index || childrenByKey.get(item.key) !== items) return;
          const labelled = items.map(child => labelAsset(child, nodes));
          if (labelled.some((child, i) => child !== items[i])) childrenByKey.set(item.key, sortTreeItems(labelled));
        }, error => {
          if (!signal.aborted && childrenByKey.get(item.key) === items) loadError.value = `节点名称读取失败，暂时显示原目录名：${error instanceof Error ? error.message : "请刷新重试"}`;
        });
      }
    } catch (error) {
      if (version === treeVersion.value && currentDirectory === directory.value && pendingLoads.get(item.key) === task) {
        const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
        loadError.value = `读取${path || "工作区"}失败：${message || (error instanceof Error ? error.message : "请重试")}。可重新展开目录或刷新重试。`;
      }
    } finally {
      if (version === treeVersion.value && pendingLoads.get(item.key) === task) {
        pendingLoads.delete(item.key);
        loadingKeys.delete(item.key);
        if (staleKeys.has(item.key) && (item.key === "root" || expandedSet.value.has(item.key))) void loadChildren(item);
      }
    }
  });
  pendingLoads.set(item.key, task);
  return task;
}
</script>

<style scoped lang="scss">
.fileTree {
  display: flex;
  flex-direction: column;
  height: 100%;
  box-sizing: border-box;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--el-bg-color-overlay);
  color: var(--el-text-color-regular);

  .dropTarget { outline: 1px solid var(--el-color-primary); outline-offset: -1px; background: var(--el-color-primary-light-9); }

  .treeHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    padding: 6px 8px 4px;
    font-size: 12px;

    .treeTitle {
      display: flex;
      align-items: center;
      gap: 5px;
      color: var(--el-text-color-primary);
      font-weight: 600;
    }

    .treeActions {
      display: flex;
      align-items: center;
      gap: 2px;
    }

    .el-button {
      width: 24px;
      height: 24px;
      padding: 0;
    }
  }

  .loadError {
    flex-shrink: 0;
    margin-bottom: 8px;
  }

  .treeTools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding: 3px 7px 6px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    :deep(.el-input) { flex: 1 1 100%; min-width: 0; margin-bottom: 3px; }
    :deep(.el-button) { margin-left: 0; flex-shrink: 0; }
  }
  .batchActions {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 8px 6px;
    font-size: 11px;
    > span { flex: 1; }
    :deep(.el-button) { margin-left: 0; padding: 4px; }
  }

  .treeContent {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 4px 4px 6px;
    overscroll-behavior: contain;
    outline: none;

    .emptyTree { padding: 18px 8px; text-align: center; font-size: 12px; color: var(--el-text-color-secondary); }
    .treeRows { position: relative; width: 100%; }
    .treeRow {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      align-items: center;
      width: 100%;
      height: 28px;
      box-sizing: border-box;
      cursor: pointer;
      border-radius: var(--ui-radius-small);
      user-select: none;
      &:hover { background: var(--el-fill-color-light); }
      &.current { background: var(--el-color-primary-light-9); color: var(--vidora-accent-text, var(--el-color-primary)); }
      :deep(.el-checkbox) { height: 28px; margin-right: 7px; }
      .expandIcon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 28px;
        flex-shrink: 0;
        color: var(--el-text-color-placeholder);
        &.expanded:not(.loading) svg { transform: rotate(90deg); }
        &.loading svg { animation: treeLoading 1s linear infinite; }
      }
    }
    &:focus-visible .treeRow.focused { outline: 1px solid var(--el-color-primary); outline-offset: -1px; }

    .fileItem {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: 1;
      min-width: 0;
      padding-right: 6px;
      font-size: 12px;
      &.cutItem { opacity: 0.5; }

      svg {
        flex-shrink: 0;
        color: var(--el-text-color-secondary);
      }
      .fileIcon { width: 16px; height: 16px; flex-shrink: 0; object-fit: contain; }
      .nodeId { flex-shrink: 0; color: var(--el-text-color-secondary); font: 10px Consolas, monospace; }

      .fileName {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        small { margin-left: 8px; color: var(--el-text-color-secondary); font-size: 10px; }
      }
    }
  }
}

.fileActionMenu {
  min-width: 170px;
  .deleteAction { color: var(--el-color-danger); }
}
@keyframes treeLoading { to { transform: rotate(360deg); } }
</style>
