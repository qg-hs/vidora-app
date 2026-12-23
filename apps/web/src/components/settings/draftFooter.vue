<template>
  <footer class="draftFooter">
    <div v-if="confirming" class="leaveNotice" role="status">
      <span>当前修改尚未保存。切换前请处理修改。</span>
      <div class="footerActions">
        <el-button text size="small" :disabled="saving" @click="emit('continue')">继续编辑</el-button>
        <el-button size="small" :disabled="saving" @click="emit('discard')">放弃并切换</el-button>
        <el-button size="small" type="primary" :loading="saving" :disabled="!canSave" @click="emit('save')">保存并切换</el-button>
      </div>
    </div>
    <div v-else class="footerRow">
      <span class="draftStatus" :class="{ dirty }">
        <span class="statusDot" aria-hidden="true" />
        {{ dirty ? '有未保存的修改' : '无未保存修改' }}
      </span>
      <div class="footerActions">
        <el-button size="small" :disabled="saving || (!dirty && !creating)" @click="emit('discard')">{{ creating ? '取消' : '放弃修改' }}</el-button>
        <el-button size="small" type="primary" :loading="saving" :disabled="!canSave || (!dirty && !creating)" @click="emit('save')">{{ saveLabel }}</el-button>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  dirty: boolean;
  confirming?: boolean;
  saving?: boolean;
  creating?: boolean;
  canSave?: boolean;
  saveLabel?: string;
}>(), { canSave: true, saveLabel: "保存修改" });
const emit = defineEmits<{ save: []; discard: []; continue: [] }>();
</script>

<style lang="scss" scoped>
.draftFooter {
  flex-shrink: 0;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);

  .footerRow, .leaveNotice {
    min-height: 48px;
    box-sizing: border-box;
    padding: 8px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
  }

  .draftStatus {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--el-text-color-secondary);

    .statusDot {
      flex-shrink: 0;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: currentColor;
    }

    &.dirty { color: var(--el-color-warning); }
  }

  .leaveNotice {
    color: var(--el-color-warning);
    background: var(--el-color-warning-light-9);
  }

  .footerActions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-inline-start: auto;

    .el-button { margin-left: 0; }
  }
}
</style>
