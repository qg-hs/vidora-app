<template>
  <div class="retakePanel nodrag nopan nowheel" @pointerdown.stop @dblclick.stop @keydown.stop>
    <strong>片段重拍</strong>
    <p v-if="!src" class="hint">请连接且仅连接一个原视频节点。</p>
    <template v-else>
      <p v-if="preparing || error" class="hint" role="status">{{ preparing ? "正在准备兼容预览…" : error }}</p>
      <video
        v-if="playbackSrc"
        :key="playbackSrc"
        ref="player"
        class="sourceVideo"
        :src="playbackSrc"
        controls
        playsinline
        preload="metadata"
        aria-label="原视频预览"
        @loadedmetadata="readDuration"
        @timeupdate="stopAtEnd"
        @ended="previewEnd = 0"
        @error="handleError" />
      <div v-if="!accepted" class="hint">
        原视频已变化，请重新确认区间。
        <el-button text :disabled="disabled || !durationMs" @click="emit('accept')">使用当前视频</el-button>
      </div>
      <template v-else-if="durationMs">
        <div class="rangeSummary" aria-hidden="true">
          <div class="rangeFill" :style="{ left: `${Math.min(100, Math.max(0, range.startMs / durationMs * 100))}%`, width: `${Math.max(0, Math.min(durationMs, range.endMs) - Math.max(0, range.startMs)) / durationMs * 100}%` }" />
        </div>
        <div v-for="edge in edges" :key="edge.key" class="timeRow">
          <span>{{ edge.label }}</span>
          <input type="range" :aria-label="edge.label" min="0" :max="durationMs" :step="1" :value="range[edge.key]"
            :disabled="disabled" @input="updateTime(edge.key, $event, 1)" />
          <input type="number" :aria-label="edge.label + '（秒）'" min="0" :max="durationMs / 1000" step="0.001" :value="range[edge.key] / 1000"
            :disabled="disabled" @change="updateTime(edge.key, $event, 1000)" />
        </div>
        <div class="selectionInfo">
          <span>已选 {{ Math.max(0, range.endMs - range.startMs) / 1000 }} 秒</span>
          <el-button text :disabled="disabled || !validRange" @click="previewSelection">预览片段</el-button>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElButton } from "element-plus";
import { useMediaPreview } from "@vidora/node-shared/mediaPreview";

type Range = { startMs: number; endMs: number };
const props = defineProps<{ src: string; range: Range; accepted: boolean; disabled: boolean }>();
const emit = defineEmits<{ range: [value: Range]; duration: [value: number]; accept: []; error: [value: unknown] }>();
const edges = [{ key: "startMs", label: "开始时间" }, { key: "endMs", label: "结束时间" }] as const;
const { src: playbackSrc, preparing, error, handleLoaded, handleError } = useMediaPreview(() => props.src, "video");
const player = ref<HTMLVideoElement>();
const durationMs = ref(0);
const previewEnd = ref(0);
const validRange = computed(() => props.range.startMs >= 0 && props.range.endMs > props.range.startMs && props.range.endMs <= durationMs.value);

watch(playbackSrc, () => {
  previewEnd.value = durationMs.value = 0;
  emit("duration", 0);
}, { flush: "sync" });

function readDuration(event: Event) {
  if (!handleLoaded(event)) return;
  const video = event.currentTarget as HTMLVideoElement;
  durationMs.value = Number.isFinite(video.duration) && video.duration > 0 ? Math.floor(video.duration * 1000) : 0;
  emit("duration", durationMs.value);
}

function updateTime(edge: keyof Range, event: Event, scale: number) {
  const field = event.target as HTMLInputElement;
  if (!Number.isFinite(field.valueAsNumber)) {
    field.value = String(props.range[edge] / scale);
    return;
  }
  const time = Math.min(durationMs.value, Math.max(0, Math.round(field.valueAsNumber * scale)));
  if (scale !== 1) field.value = String(time / scale);
  emit("range", { ...props.range, [edge]: time });
  if (!player.value) return;
  player.value.pause();
  previewEnd.value = 0;
  player.value.currentTime = time / 1000;
}

async function previewSelection() {
  const video = player.value;
  if (!video || !validRange.value) return;
  previewEnd.value = props.range.endMs / 1000;
  video.currentTime = props.range.startMs / 1000;
  try { await video.play(); }
  catch (cause) { previewEnd.value = 0; emit("error", cause); }
}

function stopAtEnd() {
  const video = player.value;
  if (!video || !previewEnd.value || video.currentTime < previewEnd.value) return;
  const end = previewEnd.value;
  previewEnd.value = 0;
  video.pause();
  video.currentTime = end;
}
</script>

<style lang="scss" scoped>
.retakePanel {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
  color: var(--el-text-color-primary);

  .sourceVideo {
    display: block;
    width: 100%;
    max-height: 180px;
    border-radius: 6px;
    background: var(--el-fill-color-dark);
  }

  .hint, .selectionInfo {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .rangeSummary { position: relative; height: 11px; border-radius: 4px; overflow: hidden; background: var(--el-fill-color); .rangeFill { position: absolute; inset-block: 0; border: 1px solid var(--el-color-primary); border-radius: 3px; background: var(--el-color-primary-light-7); } }
  .selectionInfo { display: flex; align-items: center; justify-content: space-between; gap: 8px; }

  .timeRow {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 6em;
    gap: 8px;
    align-items: center;
    font-size: 12px;

    input[type="range"] { min-width: 0; accent-color: var(--el-color-primary); }
    input[type="number"] {
      width: 100%;
      min-width: 0;
      padding: 4px;
      border: 1px solid var(--el-border-color);
      border-radius: 4px;
      background: var(--el-fill-color-blank);
      color: inherit;
    }
  }
}
</style>
