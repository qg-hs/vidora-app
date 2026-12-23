<template>
  <section class="projectList" aria-labelledby="projectListTitle">
    <header class="projectHeader">
      <div><h2 id="projectListTitle">项目</h2><p>{{ t`${workspaceStore.projectList.length} 个项目` }}</p></div>
      <div class="headerActions">
        <el-button :icon="IconFolderOpen" :disabled="disabled" @click="emit('create')">打开本地项目</el-button>
        <el-button type="primary" :icon="IconPlus" :loading="loading" :disabled="disabled" @click="emit('createBlank')">新建项目</el-button>
      </div>
    </header>
    <template v-if="workspaceStore.projectList.length">
      <div class="projectToolbar">
        <el-input v-model="search" :prefixIcon="IconSearch" clearable placeholder="搜索项目名称或路径" />
        <el-select v-model="sortOrder" aria-label="项目排序">
          <el-option label="最近打开" value="recent" /><el-option label="项目名称" value="name" />
        </el-select>
        <div class="viewSwitch" role="group" aria-label="显示方式">
          <button type="button" :class="{ active: viewMode === 'list' }" :aria-pressed="viewMode === 'list'" title="列表视图" aria-label="列表视图" @click="viewMode = 'list'"><icon-list :size="17" /></button>
          <button type="button" :class="{ active: viewMode === 'grid' }" :aria-pressed="viewMode === 'grid'" title="网格视图" aria-label="网格视图" @click="viewMode = 'grid'"><icon-layout-grid :size="17" /></button>
        </div>
      </div>
      <div v-if="sortedProjects.length" class="projectContent" :class="{ withDetails: selectedProject }">
        <div class="projectItems" :class="{ gridView: viewMode === 'grid' }">
          <div v-if="viewMode === 'list'" class="tableHeader"><span>项目名称</span><span>最近打开</span><span>操作</span></div>
          <article v-for="project in sortedProjects" :key="project.directory" class="projectRow" :class="{ selected: selectedProject?.directory === project.directory }">
            <button class="projectEntry" type="button" :disabled="disabled" :title="project.directory" :aria-pressed="selectedProject?.directory === project.directory" @click="selectProject(project)" @dblclick="emit('open', project)">
              <projectCover :directory="project.directory" />
              <span class="projectInfo"><strong>{{ project.name }}</strong><small>{{ project.directory }}</small></span>
              <span class="projectDate">{{ new Date(project.lastOpenedAt).toLocaleString(locale, { hour12: false }) }}</span>
            </button>
            <el-button class="openAction" text :disabled="disabled" @click="emit('open', project)">打开 <icon-arrow-up-right :size="16" /></el-button>
          </article>
        </div>
        <aside v-if="selectedProject" class="projectDetails">
          <header><strong>项目详情</strong><el-button text :icon="IconX" aria-label="关闭详情" @click="selectedDirectory = ''" /></header>
          <div class="detailContent">
            <projectCover :directory="selectedProject.directory" />
            <h3>{{ selectedProject.name }}</h3>
            <dl><dt>工作目录</dt><dd>{{ selectedProject.directory }}</dd><dt>最近打开</dt><dd>{{ new Date(selectedProject.lastOpenedAt).toLocaleString(locale, { hour12: false }) }}</dd></dl>
            <el-button class="openProject" type="primary" :icon="IconFolderOpen" :disabled="disabled" @click="emit('open', selectedProject)">打开项目</el-button>
            <div class="detailActions">
              <el-button text :icon="IconEdit" :disabled="disabled || exportingDirectory === selectedProject.directory" @click="renameProject(selectedProject)">重命名项目</el-button>
              <el-button text :icon="IconFileZip" :disabled="disabled || !!exportingDirectory" :loading="exportingDirectory === selectedProject.directory" @click="exportProject(selectedProject)">打包导出 ZIP</el-button>
              <el-button text type="danger" :icon="IconTrash" :disabled="disabled || exportingDirectory === selectedProject.directory" title="从列表移除，不删除文件" @click="workspaceStore.removeProject(selectedProject.directory)">从项目列表移除</el-button>
            </div>
          </div>
        </aside>
      </div>
      <div v-else class="emptyProjects"><icon-search :size="38" /><h3>未找到匹配的项目</h3><el-button @click="search = ''">清除搜索</el-button></div>
    </template>
    <div v-else class="emptyProjects">
      <span class="emptyIcon"><icon-folder-open :size="36" /></span>
      <h3>还没有项目</h3><p>新建一个项目，或打开已有的本地项目。</p>
      <div class="headerActions">
        <el-button type="primary" :icon="IconPlus" :loading="loading" :disabled="disabled" @click="emit('createBlank')">新建项目</el-button>
        <el-button :icon="IconFolderOpen" :disabled="disabled" @click="emit('create')">打开本地项目</el-button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@vidora/i18n/vue";
import axios from "axios";
import { computed, onUnmounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { IconEdit, IconFileZip, IconFolderOpen, IconPlus, IconSearch, IconTrash, IconX } from "@tabler/icons-vue";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import saveFile from "@/lib/saveFile";
import projectCover from "./projectCover.vue";

const props = defineProps<{ disabled: boolean; loading: boolean }>();
const emit = defineEmits<{ create: []; createBlank: []; open: [project: Project] }>();
const workspaceStore = useWorkspaceStore();
const pageLifetime = new AbortController();
const exportingDirectory = ref("");
const search = ref("");
const sortOrder = ref<"recent" | "name">("recent");
const viewMode = ref<"list" | "grid">("list");
const selectedDirectory = ref("");
const sortedProjects = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return workspaceStore.projectList.filter(project => !query || [project.name, project.directory].some(value => value.toLocaleLowerCase().includes(query)))
    .sort((left, right) => sortOrder.value === "recent" ? right.lastOpenedAt - left.lastOpenedAt : left.name.localeCompare(right.name, locale.value, { numeric: true }));
});
const selectedProject = computed(() => sortedProjects.value.find(project => project.directory === selectedDirectory.value));
function selectProject(project: Project) {
  selectedDirectory.value = project.directory;
}

onUnmounted(() => pageLifetime.abort());

async function exportProject(project: Project) {
  if (props.disabled || exportingDirectory.value) return;
  const directory = project.directory;
  exportingDirectory.value = directory;
  try {
    let name = project.name.replace(/[<>:"/\\|?*\x00-\x1f\x7f-\x9f]/g, "_").slice(0, 120).replace(/[. ]+$/, "");
    if (!name || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = "维景";
    const files = useWorkspaceFiles(directory);
    await saveFile(() => files.exportZip(pageLifetime.signal), `${name}.zip`);
  } catch (error) {
    if (pageLifetime.signal.aborted) return;
    let message = error instanceof Error ? error.message : translate("导出项目失败，请重试");
    if (axios.isAxiosError(error)) {
      const data = error.response?.data instanceof Blob
        ? await error.response.data.text().then(JSON.parse).catch(() => null) : error.response?.data;
      if (typeof data?.message === "string") message = data.message;
    }
    ElMessage.error(message);
  } finally { exportingDirectory.value = ""; }
}

async function renameProject(project: Project) {
  const result = await ElMessageBox.prompt("请输入项目名称", "重命名项目", {
    inputValue: project.name, confirmButtonText: "保存", cancelButtonText: "取消",
    inputValidator: value => !!value?.trim() || "项目名称不能为空",
  }).catch(() => null);
  if (result) workspaceStore.renameProject(project.directory, result.value);
}
</script>

<style lang="scss" scoped>
.projectList {
  max-width: 1540px; margin: 0 auto;
  .projectHeader {
    display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 23px;
    h2 { margin: 0; font-size: 27px; line-height: 1.25; font-weight: 650; }
    p { margin: 4px 0 0; color: var(--el-text-color-secondary); font-size: 13px; }
  }
  .headerActions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; .el-button { margin: 0; } }
  .projectToolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; .el-input { flex: 1; min-width: 0; } .el-select { flex: 0 0 126px; } }
  .viewSwitch {
    display: flex; align-items: center; padding: 3px; gap: 3px; border: 1px solid var(--el-border-color); border-radius: var(--ui-radius); background: var(--el-bg-color-overlay);
    button { display: grid; place-items: center; width: 28px; height: 26px; padding: 0; border: 0; border-radius: var(--ui-radius-small); color: var(--el-text-color-secondary); background: transparent; cursor: pointer; &.active { background: var(--el-fill-color-darker); color: var(--vidora-accent-text); } &:hover { color: var(--el-text-color-primary); } }
  }
  .projectContent {
    display: grid; grid-template-columns: minmax(0, 1fr); gap: 15px; align-items: start;
    &.withDetails { grid-template-columns: minmax(0, 1fr) minmax(240px, 28%); }
  }
  .projectItems {
    min-width: 0;
    .tableHeader { display: grid; grid-template-columns: minmax(0, 1fr) 160px 65px; gap: 10px; color: var(--el-text-color-secondary); font-size: 12px; padding: 12px 10px 8px; border-top: 1px solid var(--el-border-color-lighter); span:last-child { text-align: end; } }
    .projectRow {
      display: flex; align-items: center; gap: 7px; border: 1px solid transparent; border-bottom-color: var(--el-border-color-lighter); border-radius: var(--ui-radius-small); min-width: 0;
      &:hover { background: var(--el-fill-color-light); }
      &.selected { border-color: var(--el-color-primary-light-5); background: var(--el-color-primary-light-9); }
      .projectEntry {
        display: grid; grid-template-columns: 62px minmax(0, 1fr) 160px; align-items: center; gap: 10px; flex: 1; min-width: 0; padding: 10px; text-align: start; font: inherit; color: inherit; background: transparent; border: 0; cursor: pointer;
        &:disabled { opacity: .65; cursor: wait; }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; border-radius: var(--ui-radius-small); }
        .projectCover { aspect-ratio: 1.5; border-radius: var(--ui-radius-small); background: var(--el-fill-color); }
        .projectInfo { min-width: 0; display: grid; gap: 4px; strong, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } strong { font-size: 14px; font-weight: 600; } small { color: var(--el-text-color-secondary); font-size: 12px; } }
        .projectDate { font-size: 12px; color: var(--el-text-color-secondary); white-space: nowrap; }
      }
      .openAction { flex: 0 0 68px; margin-right: 4px; padding-inline: 4px; }
    }
    &.gridView {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); gap: 12px;
      .projectRow { display: flex; flex-direction: column; align-items: stretch; background: var(--el-bg-color-overlay); border: 1px solid var(--el-border-color-lighter); border-radius: var(--ui-radius); overflow: hidden; &.selected { border-color: var(--el-color-primary); } }
      .projectEntry { display: flex; flex-direction: column; align-items: stretch; padding: 8px; gap: 8px; .projectCover { aspect-ratio: 16/9; } .projectDate { margin-top: auto; } }
      .openAction { width: fit-content; align-self: flex-end; flex: none; margin-bottom: 4px; }
    }
  }
  .projectDetails {
    position: sticky; top: 12px; min-width: 0; max-height: calc(100dvh - var(--desktop-titlebar-height) - 32px);
    border: 1px solid var(--el-border-color-lighter); background: var(--el-bg-color-overlay); border-radius: var(--ui-radius); overflow: auto;
    > header { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; justify-content: space-between; padding: 9px 12px; border-bottom: 1px solid var(--el-border-color-lighter); background: var(--el-bg-color-overlay); font-size: 13px; }
    .detailContent {
      padding: 12px;
      .projectCover { aspect-ratio: 16/9; border-radius: var(--ui-radius-small); background: var(--el-fill-color); }
      h3 { margin: 12px 0 15px; font-size: 17px; overflow-wrap: anywhere; }
      dl { display: grid; gap: 4px; margin: 0 0 15px; dt { font-size: 12px; color: var(--el-text-color-secondary); } dd { margin: 0 0 8px; font-size: 13px; overflow-wrap: anywhere; color: var(--el-text-color-regular); } }
      .openProject { width: 100%; }
      .detailActions { display: flex; flex-direction: column; align-items: stretch; gap: 4px; margin-top: 10px; .el-button { justify-content: flex-start; margin: 0; padding-inline: 8px; } }
    }
  }
  .emptyProjects {
    min-height: max(300px, calc(100dvh - var(--desktop-titlebar-height) - 170px)); display: grid; justify-items: center; align-content: center; gap: 12px; text-align: center; color: var(--el-text-color-secondary);
    .emptyIcon { display: grid; place-items: center; width: 74px; height: 74px; border-radius: var(--ui-radius-large); background: var(--el-fill-color); color: var(--el-text-color-secondary); }
    h3 { font-size: 18px; color: var(--el-text-color-primary); margin: 0; } p { margin: 0 0 6px; font-size: 13px; }
  }
  @media (max-width: 850px) {
    .projectContent.withDetails { grid-template-columns: minmax(0, 1fr); }
    .projectDetails {
      position: fixed; inset: auto 16px 16px auto; z-index: 10; width: min(350px, calc(100vw - 100px));
      max-height: min(74dvh, calc(100dvh - 64px)); box-shadow: var(--el-box-shadow-dark);
    }
  }
  @media (max-width: 650px) { .projectHeader, .projectToolbar { flex-wrap: wrap; } .projectItems { .tableHeader { grid-template-columns: minmax(0,1fr) 65px; span:nth-child(2) { display: none; } } .projectRow .projectEntry { grid-template-columns: 48px minmax(0,1fr); .projectDate { display: none; } } } }
}
</style>
