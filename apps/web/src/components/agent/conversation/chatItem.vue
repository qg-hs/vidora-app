<template>
  <div class="chatItem" :class="[`chatItem--${role}`, { chatItemLoading: textLoading }]">
    <slot name="content" />
  </div>
</template>

<script setup lang="ts">
defineProps<{
  role?: "user" | "assistant" | "system";
  variant?: "text" | "base";
  textLoading?: boolean;
  animation?: string;
}>();
</script>

<style scoped lang="scss">
.chatItem {
  display: flex;
  min-width: 0;
  width: 100%;
}

.chatItem--user {
  justify-content: flex-end;
}
</style>
