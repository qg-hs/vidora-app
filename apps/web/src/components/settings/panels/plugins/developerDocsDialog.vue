<template>
  <el-dialog
    v-model="visible"
    :title="translate('开发者文档')"
    width="min(1080px, calc(100vw - 32px))"
    top="4vh"
    alignCenter
    appendToBody
    destroyOnClose
    class="developerDocsDialog">
    <div class="developerDocsLayout">
      <nav class="developerDocsNav" aria-label="开发者文档目录">
        <button
          v-for="doc in developerDocs"
          :key="doc.path"
          type="button"
          class="developerDocsNavItem"
          :aria-current="doc.path === current.path ? 'page' : undefined"
          @click="selectDoc(doc)">
          {{ doc.title }}
        </button>
      </nav>
      <el-scrollbar ref="contentScrollbar" class="developerDocsContent" maxHeight="68vh">
        <div @click.capture="handleContentClick">
          <messageMarkdown :content="current.content" />
        </div>
      </el-scrollbar>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { nextTick, ref } from "vue";
import { ElMessage } from "element-plus";
import { translate } from "@vidora/i18n/vue";
import messageMarkdown from "@/components/messageMarkdown.vue";
import { developerDocByPath, developerDocs, type DeveloperDoc } from "@/lib/developerDocs";
import { isTauri } from "@/lib/apiUrl";

const visible = defineModel<boolean>({ required: true });
const current = ref<DeveloperDoc>(developerDocs[0]!);
const contentScrollbar = ref<{ setScrollTop(value: number): void }>();
const docAliases: Record<string, string> = {
  "packages/plugins/nodes": "docs/07-节点插件-packages-nodes.md",
  "packages/plugins/tools": "docs/10-工具插件-packages-tools.md",
  "packages/plugins/skills": "docs/11-技能与团队.md",
  "packages/core/providers/types.d.ts": "docs/05-核心基础包-packages.md",
  ".github/workflows/desktop-release.yml": "docs/development.md",
  "apps/desktop/scripts/releaseNotes.md": "docs/development.md",
};

function selectDoc(doc: DeveloperDoc) {
  current.value = doc;
  void nextTick(() => contentScrollbar.value?.setScrollTop(0));
}

function resolveDocPath(base: string, href: string) {
  const path = href.split(/[?#]/, 1)[0] ?? "";
  const parts = base.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

function handleContentClick(event: MouseEvent) {
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement)) return;
  const href = anchor.getAttribute("href");
  if (!href || href.startsWith("#")) return;
  if (/^https?:\/\//i.test(href)) {
    if (!isTauri()) return;
    event.preventDefault();
    event.stopPropagation();
    void import("@tauri-apps/plugin-opener")
      .then(({ openUrl }) => openUrl(href))
      .catch(error => console.warn("打开外部链接失败：", error));
    return;
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith("//")) return;
  event.preventDefault();
  event.stopPropagation();
  const target = resolveDocPath(current.value.path, href);
  const doc = developerDocByPath.get(docAliases[target] ?? target);
  if (doc) {
    selectDoc(doc);
    return;
  }
  ElMessage.info(`该内容未包含在应用内文档中：${target}`);
}
</script>

<style lang="scss" scoped>
.developerDocsLayout {
  display: flex;
  gap: 18px;
  min-height: 0;
}

.developerDocsNav {
  display: flex;
  flex: 0 0 210px;
  flex-direction: column;
  gap: 2px;
  max-height: 68vh;
  padding-right: 8px;
  overflow-y: auto;
  border-right: 1px solid var(--el-border-color-lighter);
}

.developerDocsNavItem {
  padding: 7px 9px;
  border: 0;
  border-radius: var(--el-border-radius-base);
  background: transparent;
  color: var(--el-text-color-regular);
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover { background: var(--el-fill-color-light); }
  &[aria-current="page"] {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
  }
  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }
}

.developerDocsContent {
  flex: 1;
  min-width: 0;
}

@media (max-width: 720px) {
  .developerDocsLayout { flex-direction: column; }
  .developerDocsNav {
    flex: none;
    flex-direction: row;
    max-height: none;
    padding: 0 0 8px;
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }
  .developerDocsNavItem { white-space: nowrap; }
}
</style>
