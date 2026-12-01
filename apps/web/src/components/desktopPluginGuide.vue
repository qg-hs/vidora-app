<template>
  <el-dialog v-model="visible" :title="translate('插件开发指南')" width="min(900px, 92vw)" alignCenter appendToBody>
    <el-scrollbar maxHeight="68vh">
      <messageMarkdown :content="guide" lang="zh-CN" />
    </el-scrollbar>
  </el-dialog>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import messageMarkdown from "./messageMarkdown.vue";
import guide from "../../../../docs/pluginDevelopment.md?raw";

const visible = defineModel<boolean>({ required: true });
</script>
