<template>
  <span class="brandLogo" role="img" aria-label="维景" v-html="logoRaw" />
</template>

<script setup lang="ts">
import logoRaw from "@vidora/assets/logo.svg?raw";
</script>

<style lang="scss" scoped>
.brandLogo {
  display: inline-block;
  flex-shrink: 0;
  line-height: 0;

  :deep(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
}
</style>
