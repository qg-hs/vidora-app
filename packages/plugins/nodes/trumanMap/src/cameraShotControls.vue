<template>
  <div class="shotControls" role="group" aria-label="这段镜头" @keydown.stop>
    <div class="presetRow" role="group" aria-label="景别"><span>景别</span><div><button v-for="size in shotSizes" :key="size.kind" type="button" :disabled="disabled" :title="size.title + '（按跟拍或注视的人算焦段，焦段不够时前后挪机位）'" @click="emit('shotSize', size.kind)">{{ size.name }}</button></div></div>
    <div class="presetRow" role="group" aria-label="角度"><span>角度</span><div><button v-for="angle in cameraAngles" :key="angle.kind" type="button" :disabled="disabled" :title="angle.title" @click="emit('cameraAngle', angle.kind)">{{ angle.name }}</button></div></div>
    <div class="presetRow" role="group" aria-label="运镜"><span>运镜</span><div><button v-for="move in cameraMoves" :key="move.kind" type="button" :disabled="disabled" :title="move.title" @click="emit('cameraMove', move.kind)">{{ move.name }}</button></div></div>
    <label class="feelRow" title="晃动幅度，0为三脚架般稳定"><span>晃动</span><el-slider :modelValue="shake" :min="0" :max="1" :disabled="disabled" :step="0.05" :showTooltip="false" aria-label="晃动幅度" @input="value => setFeel('shake', value, true)" @change="value => setFeel('shake', value, false)" /><output>{{ Math.round(shake * 100) }}%</output></label>
    <label class="feelRow" title="晃动快慢：慢像肩扛，快像奔跑"><span>节奏</span><el-slider :modelValue="shakeRate" :min="0.25" :max="4" :step="0.05" :showTooltip="false" :disabled="disabled || shake <= 0" aria-label="晃动节奏" @input="value => setFeel('shakeRate', value, true)" @change="value => setFeel('shakeRate', value, false)" /><output>{{ shakeRate.toFixed(2) }}×</output></label>
    <label class="feelRow" title="开：起步慢慢加速、结束慢慢停下；关：全程匀速"><span>缓动</span><el-switch :modelValue="easeInOut" :disabled="disabled" size="small" aria-label="缓入缓出" @change="value => emit('shotFeel', { easing: value ? 'smooth' : 'linear' }, false)" /><output>{{ easeInOut ? '缓入缓出' : '匀速' }}</output></label>
  </div>
</template>

<script setup lang="ts">
import { ElSlider, ElSwitch } from "element-plus";

defineProps<{ shake: number; shakeRate: number; easeInOut: boolean; disabled?: boolean }>();
const emit = defineEmits<{ cameraMove: [kind: string]; shotSize: [kind: string]; cameraAngle: [kind: string]; shotFeel: [patch: { shake?: number; shakeRate?: number; easing?: "smooth" | "linear" }, live: boolean] }>();

const cameraMoves = [
  { kind: "push", name: "推近", title: "推：机位沿视线向前移，画面逐渐变紧" }, { kind: "pull", name: "拉远", title: "拉：机位沿视线后退，逐渐交代环境" },
  { kind: "truckLeft", name: "左移", title: "移：机位横向向左平移" }, { kind: "truckRight", name: "右移", title: "移：机位横向向右平移" },
  { kind: "craneUp", name: "升", title: "升：机位上升（升降臂）" }, { kind: "craneDown", name: "降", title: "降：机位下降" },
  { kind: "panLeft", name: "左摇", title: "摇：机位不动，镜头向左摇约35°" }, { kind: "panRight", name: "右摇", title: "摇：机位不动，镜头向右摇约35°" },
  { kind: "orbitLeft", name: "左绕", title: "环绕：绕注视点向左转40°" }, { kind: "orbitRight", name: "右绕", title: "环绕：绕注视点向右转40°" },
  { kind: "zoomIn", name: "变焦推", title: "变焦：焦段逐渐拉长到约1.8倍，机位不动" }, { kind: "clear", name: "清除", title: "清除这段镜头的轨迹和关键点，回到固定机位" },
] as const;
const cameraAngles = [
  { kind: "eye", name: "平视", title: "平视：机位和人眼差不多高，最自然的视角" }, { kind: "high", name: "俯拍", title: "俯拍：机位在上往下看，人显得弱小、被压迫" }, { kind: "low", name: "仰拍", title: "仰拍：机位在下往上看，人显得高大、有压迫感" },
  { kind: "overhead", name: "顶拍", title: "顶拍：几乎垂直往下，交代走位和空间关系" }, { kind: "dutch", name: "荷兰角", title: "荷兰角：画面倾斜15°，不安、失衡（再点一次扶正）" },
] as const;
const shotSizes = [
  { kind: "extremeWide", name: "大全", title: "大全景：人很小，交代整个环境" }, { kind: "wide", name: "全景", title: "全景：人全身入画、头脚留余" }, { kind: "medium", name: "中景", title: "中景：膝盖或腰部以上" },
  { kind: "close", name: "近景", title: "近景：胸部以上" }, { kind: "closeUp", name: "特写", title: "特写：脸部" },
] as const;

function setFeel(key: "shake" | "shakeRate", value: number | number[], live: boolean) {
  const next = Array.isArray(value) ? value[0] : value;
  if (next !== undefined && Number.isFinite(next)) emit("shotFeel", { [key]: next }, live);
}
</script>

<style scoped lang="scss">
.shotControls {
  display: grid;
  gap: 10px;
  color: var(--el-text-color-regular);
  font-size: 12px;

  .presetRow {
    display: grid;
    gap: 4px;

    > div { display: flex; flex-wrap: wrap; gap: 4px; }
    button {
      min-height: 25px;
      padding: 3px 8px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: var(--ui-radius-small, 6px);
      background: var(--el-fill-color-light);
      color: inherit;
      font: inherit;
      font-size: 11px;
      cursor: pointer;
      &:hover:not(:disabled) { color: var(--vidora-accent-text, var(--el-color-primary)); border-color: var(--el-color-primary-light-5); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
    }
  }

  .feelRow {
    display: grid;
    grid-template-columns: 35px minmax(0, 1fr) 52px;
    align-items: center;
    gap: 6px;
    min-height: 24px;
    > .el-slider { min-width: 0; height: 24px; --el-slider-height: 4px; --el-slider-button-size: 12px; }
    output { color: var(--el-text-color-secondary); text-align: end; font-size: 11px; font-variant-numeric: tabular-nums; }
  }
}
</style>
