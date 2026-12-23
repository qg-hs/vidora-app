<template>
  <el-button v-if="!hideTrigger" class="workspaceButton" text :icon="IconFolder" :loading="selecting" :disabled="loading || disabled" :title="selectedDirectory || '选择工作目录'" aria-label="选择工作目录" @click="chooseDirectory">
    <span class="directoryName">{{ selectedDirectory ? selectedDirectory.split(/[\\/]/).filter(Boolean).at(-1) || selectedDirectory : '工作目录' }}</span>
    <component :is="dialogVisible ? IconChevronUp : IconChevronDown" :size="14" aria-hidden="true" />
  </el-button>
  <el-dialog v-model="dialogVisible" title="选择服务器工作目录" width="min(660px, calc(100vw - 32px))" alignCenter appendToBody :closeOnClickModal="!editing" :closeOnPressEscape="!editing" :showClose="!editing" @close="finishSelection?.(null)">
    <template #header><div class="workspaceHeading"><icon-folder-open :size="17" aria-hidden="true" />选择服务器工作目录</div></template>
    <div class="workspaceBrowser">
      <div class="directoryHeader">
        <el-button :icon="IconArrowLeft" circle :disabled="loading || editing || !listing?.path" aria-label="上一级目录" @click="loadDirectory(listing?.parent ?? '')" />
        <el-text class="directoryPath" truncated :title="listing?.absolutePath"><span>服务器工作区</span><template v-if="listing?.path"><span class="pathSeparator"> / </span>{{ listing.path }}</template></el-text>
        <el-button :icon="IconFolderPlus" :disabled="loading || editing || !listing || !!browseError" @click="manageEntry('mkdir')">新建文件夹</el-button>
      </div>
      <el-alert v-if="browseError" :title="browseError" type="error" :closable="false" />
      <el-table v-loading="loading" :data="listing?.entries ?? []" height="min(310px, 42vh)" size="small" emptyText="当前目录为空">
        <el-table-column label="名称" minWidth="160">
          <template #default="{ row }">
            <el-button v-if="row.type === 'directory'" class="entryName" link :icon="IconFolder" :title="row.name" :disabled="loading || editing" @click="loadDirectory([listing?.path, row.path].filter(Boolean).join('/'))">{{ row.name }}</el-button>
            <span v-else class="fileName" :title="row.name"><icon-file :size="18" aria-hidden="true" /><span>{{ row.name }}</span></span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="112" align="right">
          <template #default="{ row }">
            <el-button link :disabled="loading || editing" :aria-label="`重命名 ${row.name}`" @click="manageEntry('rename', row as WorkspaceEntry)">重命名</el-button>
            <el-button link type="danger" :disabled="loading || editing" :aria-label="`删除 ${row.name}`" @click="manageEntry('remove', row as WorkspaceEntry)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <template #footer>
      <div class="workspaceFooter">
        <span v-if="listing?.absolutePath" class="absolutePath" :title="listing.absolutePath">{{ listing.absolutePath }}</span>
        <div class="footerActions">
          <el-button :disabled="editing" @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" :disabled="loading || editing || !listing || !!browseError" @click="confirmDirectory">选择此目录</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import axios from "axios";
import { translate } from "@vidora/i18n/vue";
import { onBeforeUnmount, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { IconFolder, IconFolderPlus, IconFolderOpen, IconFile, IconChevronDown, IconChevronUp, IconArrowLeft } from "@tabler/icons-vue";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { isTauri } from "@/lib/apiUrl";

type WorkspaceEntry = { name: string; path: string; type: "file" | "directory" };
type DirectoryListing = {
  path: string;
  absolutePath: string;
  parent: string | null;
  entries: WorkspaceEntry[];
};

const selectedDirectory = defineModel<string>({ default: "" });
const props = defineProps<{ disabled?: boolean; hideTrigger?: boolean }>();
const dialogVisible = ref(false);
const selecting = ref(false);
const loading = ref(false);
const editing = ref(false);
const listing = ref<DirectoryListing>();
const browseError = ref("");
let finishSelection: ((directory: string | null) => void) | undefined;
onBeforeUnmount(() => finishSelection?.(null));
defineExpose({ chooseDirectory, selecting });

async function chooseDirectory(): Promise<string | null> {
  if (selecting.value || loading.value || props.disabled) return null;
  selecting.value = true;
  try {
    if (isTauri()) {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({ directory: true, multiple: false });
      const directory = typeof selected === "string" ? selected : null;
      if (directory) selectedDirectory.value = directory;
      return directory;
    }
    const { data } = await axios.post<{ code: number; data: { native: boolean; directory: string | null } }>("/api/workspaces/selectDirectory", null, { headers: { "x-vidora-workspace": "1" } });
    if (data.data.native) {
      if (data.data.directory) selectedDirectory.value = data.data.directory;
      return data.data.directory;
    }
    dialogVisible.value = true;
    void loadDirectory("");
    return await new Promise<string | null>(resolve => { finishSelection = resolve; });
  } catch (error) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message || "无法打开文件夹选择器，请重试" : "无法打开文件夹选择器，请重试");
    return null;
  }
  finally { selecting.value = false; finishSelection = undefined; }
}

async function loadDirectory(path: string) {
  if (loading.value) return;
  loading.value = true;
  browseError.value = "";
  try {
    const { data } = await axios.get<{ code: number; data: Omit<DirectoryListing, "entries">; message: string }>("/api/workspaces/list", { params: { path } });
    if (data.code !== 200) throw new Error(data.message);
    listing.value = { ...data.data, entries: [] };
    const { entries } = await useWorkspaceFiles(data.data.absolutePath).list();
    listing.value = { ...data.data, entries: entries.sort((a, b) => Number(b.type === "directory") - Number(a.type === "directory") || a.name.localeCompare(b.name, "zh-CN", { numeric: true })) };
  } catch (err) {
    browseError.value = axios.isAxiosError<{ message?: string }>(err) ? err.response?.data?.message || "读取目录失败，请重试" : "读取目录失败，请重试";
  } finally { loading.value = false; }
}

async function manageEntry(action: "mkdir" | "rename" | "remove", entry?: WorkspaceEntry) {
  const directory = listing.value;
  if (!directory || loading.value || editing.value || browseError.value || (action !== "mkdir" && !entry)) return;
  const files = useWorkspaceFiles(directory.absolutePath);
  editing.value = true;
  try {
    if (action === "remove" && entry) {
      await ElMessageBox.confirm(entry.type === "directory"
        ? `确定删除文件夹“${entry.name}”及其全部内容？此操作无法撤销。`
        : `确定删除文件“${entry.name}”？此操作无法撤销。`, "删除确认", {
        type: "warning", confirmButtonText: "删除", cancelButtonText: "取消",
      });
      await files.remove(entry.path, entry.type === "directory");
    } else {
      const { value } = await ElMessageBox.prompt("请输入名称", action === "mkdir" ? "新建文件夹" : "重命名", {
        inputValue: entry?.name ?? "新建文件夹",
        inputValidator: value => {
          const name = value?.trim();
          return !!name && name !== "." && name !== ".." && !/[\\/:*?"<>|\u0000-\u001f]/.test(name) || translate("请输入有效的单个文件或文件夹名称");
        },
        confirmButtonText: action === "mkdir" ? "创建" : "保存", cancelButtonText: "取消",
      });
      const name = value.trim();
      if (action === "mkdir") await files.mkdir(name);
      else if (entry && name !== entry.name) await files.rename(entry.path, name);
      else return;
    }
    if (entry?.type === "directory") {
      const path = `${directory.absolutePath.replaceAll("\\", "/").replace(/\/$/, "")}/${entry.path}`;
      const selected = selectedDirectory.value.replaceAll("\\", "/").replace(/\/$/, "");
      if (selected === path || selected.startsWith(`${path}/`)) selectedDirectory.value = "";
    }
    await loadDirectory(directory.path);
  } catch (error) {
    if (error !== "cancel" && error !== "close") ElMessage.error(axios.isAxiosError<{ message?: string }>(error)
      ? error.response?.data?.message || "操作失败，请重试" : error instanceof Error ? error.message : "操作失败，请重试");
  } finally { editing.value = false; }
}

function confirmDirectory() {
  if (loading.value || editing.value || !listing.value || browseError.value) return;
  selectedDirectory.value = listing.value.absolutePath;
  finishSelection?.(listing.value.absolutePath);
  dialogVisible.value = false;
}
</script>

<style lang="scss" scoped>
.workspaceButton {
  max-width: min(340px, 100%);

  :deep(> span) { min-width: 0; gap: 6px; }
  .directoryName { overflow: hidden; text-overflow: ellipsis; }
  svg { flex-shrink: 0; }
}

.workspaceHeading {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);

  > svg { color: var(--vidora-accent-text, var(--el-color-primary)); }
}

.workspaceBrowser {
  display: flex;
  flex-direction: column;
  gap: 9px;

  .directoryHeader {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 6px;
    border-radius: var(--ui-radius);
    background: var(--el-fill-color-light);

    .directoryPath { flex: 1; min-width: 0; font-size: 12px; }
    .pathSeparator { color: var(--el-text-color-secondary); }
    .el-button { flex-shrink: 0; }
  }

  :deep(.el-table) { border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius); }
  :deep(.el-table__cell) { padding: 6px 0; }

  .entryName {
    max-width: 100%;
    color: var(--el-text-color-regular);
    :deep(.el-icon) { font-size: 16px; color: var(--el-text-color-secondary); }
    :deep(> span) { overflow: hidden; text-overflow: ellipsis; }
    &:hover { color: var(--vidora-accent-text, var(--el-color-primary)); }
  }

  .fileName {
    display: flex;
    align-items: center;
    gap: 6px;
    svg { flex-shrink: 0; color: var(--el-text-color-secondary); }
    span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  }
}
.workspaceFooter {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;

  .absolutePath {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--el-text-color-secondary);
    font-size: 11px;
    text-align: left;
    direction: ltr;
  }
  .footerActions { display: flex; flex-shrink: 0; gap: 6px; .el-button { margin: 0; } }
  @media (max-width: 500px) { flex-wrap: wrap; .absolutePath { flex: 1 1 100%; } }
}
</style>
