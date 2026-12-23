<template>
  <div class="workspaceMenu">
    <el-card shadow="never" :bodyStyle="{ padding: '3px 4px' }">
      <div class="menuContent">
        <el-button class="agentButton" text :type="agentVisible ? 'primary' : 'default'" :aria-pressed="agentVisible" aria-label="Vidora Agent" aria-controls="agentPanel" @click="agentVisible = !agentVisible">
          <icon-sparkles :size="16" aria-hidden="true" />
          <span>Agent</span>
        </el-button>
        <span class="menuDivider" aria-hidden="true" />
        <el-button class="toolButton" text aria-label="退出项目" title="退出项目" @click="exitVisible = true">
          <icon-logout :size="16" aria-hidden="true" />
        </el-button>
        <el-button class="toolButton" text :aria-label="hasDesktopUpdate ? '设置，有新版本可用' : '设置'" title="设置" @click="emit('openSettings')">
          <el-badge isDot :hidden="!hasDesktopUpdate">
            <icon-settings :size="16" aria-hidden="true" />
          </el-badge>
        </el-button>
      </div>
    </el-card>
    <el-dialog v-model="exitVisible" title="退出项目" width="360px" alignCenter appendToBody>
      <div class="exitMessage">
        <span class="exitIcon"><icon-logout :size="17" aria-hidden="true" /></span>
        <span>是否退出当前项目并返回首页？</span>
      </div>
      <template #footer>
        <el-button @click="exitVisible = false">取消</el-button>
        <el-button type="primary" :loading="leaving" @click="exitProject">退出项目</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { IconLogout, IconSettings, IconSparkles } from "@tabler/icons-vue";
import { hasDesktopUpdate } from "@/stores/desktopUpdate";

const agentVisible = defineModel<boolean>("agentVisible", { default: false });
const emit = defineEmits<{ openSettings: [] }>();
const router = useRouter();
const exitVisible = ref(false);
const leaving = ref(false);

async function exitProject() {
  if (leaving.value) return;
  leaving.value = true;
  try {
    await router.push("/home");
  } finally {
    leaving.value = false;
  }
}
</script>

<style scoped lang="scss">
.workspaceMenu {
  .menuContent {
    display: flex;
    align-items: center;
    gap: 2px;

    .agentButton {
      height: 28px;
      margin: 0;
      padding: 0 7px;
      font-size: 12px;
      font-weight: 550;

      :deep(> span) { display: flex; align-items: center; gap: 5px; }
    }

    .menuDivider { width: 1px; height: 16px; margin: 0 2px; background: var(--el-border-color-light); }

    .toolButton {
      width: 28px;
      height: 28px;
      margin: 0;
      padding: 0;
    }
  }
}
.exitMessage {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--el-text-color-regular);
  font-size: 13px;

  .exitIcon {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    border-radius: var(--ui-radius);
    color: var(--vidora-accent-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
  }
}
</style>
