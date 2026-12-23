<template>
  <el-dialog v-model="visible" :title="translate('插件开发指南')" width="min(900px, calc(100vw - 32px))" alignCenter appendToBody>
    <template #header>
      <div class="guideHeading"><icon-book :size="17" aria-hidden="true" /><span>{{ translate('插件开发指南') }}</span></div>
    </template>
    <el-scrollbar maxHeight="70vh">
      <article class="guideArticle"><messageMarkdown :content="guide" lang="zh-CN" /></article>
    </el-scrollbar>
  </el-dialog>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import { IconBook } from "@tabler/icons-vue";
import messageMarkdown from "./messageMarkdown.vue";
import guide from "../../../../docs/pluginDevelopment.md?raw";

const visible = defineModel<boolean>({ required: true });
</script>

<style scoped lang="scss">
.guideHeading {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--el-text-color-primary);
  font-size: 15px;
  font-weight: 600;

  > svg { color: var(--vidora-accent-text, var(--el-color-primary)); }
}

.guideArticle {
  max-width: 770px;
  margin-inline: auto;
  padding: 4px 16px 16px;

  @media (max-width: 540px) { padding-inline: 2px; }
}
</style>
