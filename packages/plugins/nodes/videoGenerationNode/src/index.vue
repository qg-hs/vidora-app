<template>
  <nodeSkeleton
    v-bind="nodeProps"
    v-model:bottomVisible="node.selected"
    :topVisible="node.selected"
    topWidth="max-content"
    :downloadUrl="previewUrl"
    :downloadName="outputFile?.url.split(/[\\/]/).at(-1)"
    @fullscreen="player?.enterFullscreen()"
    :bottomWidth="660"
    :style="videoSize && { width: `${videoSize.width + 18}px`, '--videoDisplayHeight': `${videoSize.height}px` }">
    <template #topActions>
      <el-button :icon="IconMusic" text :disabled="!outputFile || generating || deleting || uploading || actions?.processing" @click.stop="actions?.open('extractAudio')">提取音轨</el-button>
      <el-button :icon="IconLayersSubtract" text :disabled="!outputFile || generating || deleting || uploading || actions?.processing" @click.stop="actions?.open('separate')">分离音视频</el-button>
      <el-button :icon="IconScissors" text :disabled="!outputFile || generating || deleting || uploading || actions?.processing" @click.stop="actions?.open('trim')">截取片段</el-button>
      <el-button v-if="actions?.canRetake" text :disabled="!outputFile || generating || deleting || uploading || actions.processing || actions.creatingAnalysis" @click.stop="actions.createRetake()">片段重拍</el-button>
      <el-button :icon="IconMovie" text :loading="actions?.creatingAnalysis" :disabled="!outputFile || generating || deleting || uploading || actions?.processing || actions?.creatingAnalysis" @click.stop="actions?.createFrameAnalysis()">逐帧拉片</el-button>
      <mediaHistory mediaType="video" :current="outputFile" :disabled="generating || deleting || uploading" @select="outputs.video = { dataType: 'VIDEO', value: $event }" />
      <el-button :icon="IconTransfer" :loading="uploading" :disabled="generating || deleting" text title="替换视频" aria-label="替换视频" @click.stop="fileInput?.click()">替换视频</el-button>
      <input ref="fileInput" type="file" accept="video/*" hidden aria-label="选择替换视频" :disabled="generating || deleting || uploading" @change="replaceOutput" />
    </template>
    <template #topRightActions>
      <el-dropdown trigger="click" placement="bottom-end" :disabled="!player?.ready || player?.capturing || generating || deleting || uploading" @command="player?.captureFrame($event)">
        <el-button :icon="IconPhotoScan" :loading="player?.capturing" :disabled="!player?.ready || player?.capturing || generating || deleting || uploading" text title="截取视频帧" aria-label="截取视频帧" />
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="current" :icon="IconPhotoScan">截取当前帧</el-dropdown-item>
            <el-dropdown-item command="first" :icon="IconPlayerSkipBack">截取首帧</el-dropdown-item>
            <el-dropdown-item command="last" :icon="IconPlayerSkipForward">截取尾帧</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </template>
    <div ref="previewElement" v-loading="generating || uploading" class="videoContent nopan" :aria-busy="generating || uploading || previewLoading">
      <videoPlayer
        v-if="previewUrl"
        ref="player"
        :src="previewUrl"
        :initialTime="previewTime"
        :playRequested="playRequested"
        label="生成视频"
        @playRequestHandled="playRequested = false"
        @loadedmetadata="resizeVideo" />
      <button
        v-else-if="outputFile"
        type="button"
        class="videoCover nodrag"
        :class="{ hasPoster: previewPoster }"
        :disabled="previewLoading"
        :aria-label="previewLabel"
        :title="previewLabel"
        @click.stop="openPreview">
        <img v-if="previewPoster" :src="previewPoster" alt="" draggable="false" @load="resizeFromPoster" />
        <span class="previewControl" aria-hidden="true">
          <el-icon v-if="previewLoading" class="is-loading" :size="18"><icon-loader-2 :size="18" /></el-icon>
          <icon-refresh v-else-if="previewFailed" :size="18" />
          <icon-player-play-filled v-else :size="18" />
        </span>
      </button>
      <div v-else class="videoEmpty" role="img" aria-label="暂无生成视频">
        <icon-camera-ai :size="48" stroke="1.25" aria-hidden="true" />
      </div>
    </div>
    <template #bottom>
      <el-card class="promptCard" shadow="never" :bodyStyle="{ padding: '11px 13px 10px' }">
        <retakePanel
          v-if="data.retake"
          :src="retakeSourceUrl"
          :range="data.retake"
          :accepted="retakeSourceAccepted"
          :disabled="generating || deleting"
          @range="setRetakeRange"
          @duration="retakeDuration = $event"
          @accept="acceptRetakeSource"
          @error="showNodeError($event, '片段预览失败')" />
        <referenceItem
          v-if="!data.retake && refList.length"
          v-model="refList"
          @preview="setReferencePreview"
          @remove="removeReference" />
        <div v-if="!data.retake && frameMode" class="referenceHint">
          {{ selectedMode === "startFrameOptional" ? "仅一张图片时作为尾帧；两张图片按顺序作为首帧、尾帧" : "图片引用按顺序作为首帧、尾帧" }}
        </div>
        <div v-else-if="!data.retake && mediaCounts.video" class="referenceHint">参考视频仅发送画面，不包含原音轨。</div>
        <el-input v-if="data.retake" v-model="data.prompt" type="textarea" :rows="2" :disabled="generating || deleting"
          placeholder="描述要重拍的内容，以及希望保留的画面或动作" aria-label="重拍提示词" />
        <promptInput v-else v-model="data.promptModel" v-model:text="data.prompt" :references="referenceMentions" :materials="materialMentions" :selectMaterial="selectMaterialReference" :selectAsset="selectAssetReference" expandable />
        <p v-if="retakeHint" class="referenceHint" role="status">{{ retakeHint }}</p>
        <p v-else-if="data.retake && selectedModel?.retake" class="referenceHint">
          {{ selectedModel.retake.input === "source" ? "重拍会发送完整原视频给所选供应商。" : "重拍只发送选中的片段给所选供应商。" }}
        </p>
        <div class="promptFooter">
          <modelSelect
            :empty="!models.length" settingsPanel="mediaModel"
            :modelValue="selectedModel ? data.model : ''"
            class="modelSelect"
            filterable
            :loading="modelsLoading"
            :disabled="generating || deleting"
            placeholder="选择模型"
            aria-label="生成模型"
            :noDataText="data.retake ? '请先配置支持片段重拍的模型' : '请先在设置中添加视频模型'"
            placement="top-start"
            @update:modelValue="selectModel"
            @visibleChange="(visible: boolean) => visible && loadModels().catch((error) => showNodeError(error, '模型读取失败'))">
            <template v-if="!selectedModel" #prefix><icon-sparkles :size="17" /></template>
            <template #label="{ label }"><modelLabel :label="label" :providerId="selectedModel?.providerId" :modelId="selectedModel?.modelId" /></template>
            <el-option-group v-for="provider in modelGroups" :key="provider.id" :label="provider.label">
              <el-option
                v-for="item in provider.models"
                :key="item.modelId"
                :label="item.label"
                :value="getNodeModelKey(item)">
                <modelLabel :label="item.label" :providerId="item.providerId" :modelId="item.modelId" />
              </el-option>
            </el-option-group>
          </modelSelect>
          <generationSettings
            v-if="!data.retake"
            v-model:duration="data.duration"
            v-model:resolution="data.resolution"
            v-model:ratio="data.ratio"
            v-model:mode="data.mode"
            v-model:generateAudio="data.generateAudio"
            v-model:other="data.other"
            :ratios="ratioOptions"
            :model="selectedModel"
            :disabled="generating || deleting || !selectedModel" />
          <div class="generationActions">
            <span v-if="pendingRecovery && !generating" class="generationState" role="status">待复查</span>
            <span v-else-if="generating" class="generationState" role="status">生成中</span>
            <mediaPrice v-if="generationInput" :input="{ ...generationInput, mediaType: 'video' }" :supported="selectedModel?.supportsPrice === true" />
            <el-button
              class="sendButton"
              :type="generating ? 'default' : 'primary'"
              :icon="generating ? IconPlayerStop : IconArrowUp"
              :disabled="cancelling || deleting || uploading || (!generating && !pendingRecovery && (!generationPrompt || !selectedModel || (data.retake && !generationInput)))"
              :title="generateLabel"
              :aria-label="generateLabel"
              @click="generating ? generationState.cancel().catch(error => showNodeError(error, '停止生成失败')) : startGeneration().catch((error) => showNodeError(error, '视频生成失败'))" />
          </div>
        </div>
      </el-card>
    </template>
  </nodeSkeleton>
  <videoActions ref="actions" :file="outputFile" :disabled="generating || deleting || uploading" />
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref, shallowRef, watch } from "vue";
import { ElButton, ElCard, ElOption, ElOptionGroup, ElLoading, ElDropdown, ElDropdownMenu, ElDropdownItem, ElIcon, ElInput } from "element-plus";
import { IconCameraAi, IconSparkles, IconArrowUp, IconPlayerPlayFilled, IconPlayerStop, IconLoader2, IconRefresh, IconTransfer, IconMusic, IconLayersSubtract, IconScissors, IconMovie, IconPhotoScan, IconPlayerSkipBack, IconPlayerSkipForward } from "@tabler/icons-vue";
import { findNodeModel, getNodeModelIdentity, getNodeModelKey, nodeSkeleton, nodeTools, useNode, useNodeModelMemory, useNodeModelSelection, z, type NodeMediaModel, type NodeVideoRequest, type NodeHandle } from "@vidora/nodes-scaffold/runtime";
import { useCanvasFlow } from "@vidora/nodes-scaffold/flowCompat";
import { groupNodeModels } from "@vidora/node-shared/groupNodeModels";
import modelLabel from "@vidora/node-shared/modelLabel";
import modelSelect from "@vidora/node-shared/modelSelect";
import { showNodeError } from "@vidora/node-shared/showNodeError";
import { useNodeGeneration } from "@vidora/node-shared/useNodeGeneration";
import { getModelFormValues, useModelForm } from "@vidora/node-shared/useModelForm";
import { useNodeReferences } from "@vidora/node-shared/useNodeReferences";
import { useShotBindings } from "@vidora/node-shared/useShotBindings";
import { getPromptText } from "@vidora/node-shared/promptText";
import promptInput from "@vidora/node-shared/promptInput";
import videoPlayer from "@vidora/node-video/videoPlayer";
import { getMediaMimeType } from "@vidora/node-shared/mediaTypes";
import videoActions from "@vidora/node-video/videoActions";
import referenceItem from "@vidora/node-shared/referenceItem";
import mediaHistory from "@vidora/node-shared/mediaHistory";
import mediaPrice from "@vidora/node-shared/mediaPrice";
import generationSettings from "./components/generationSettings.vue";
import retakePanel from "./components/retakePanel.vue";

defineOptions({
  inheritAttrs: false,
  icon: IconCameraAi,
  handles: [
    { id: "in", type: "target", dataType: ["IMAGE", "VIDEO", "AUDIO", "STRING"], label: "图片、视频、音频、文本输入" },
    { id: "video", type: "source", dataType: "VIDEO", label: "视频输出" },
  ] satisfies NodeHandle[],
});
const vLoading = ElLoading.directive;
const { id, node, nodeProps, nodeEvent, outputs, files, ai, previewReady, updateNodeInternals } = useNode({
  label: "视频生成",
  onModelsChanged: () => void refreshProviderModels(),
});
type PromptModel = NonNullable<InstanceType<typeof promptInput>["$props"]["modelValue"]>;
type RetakeSelection = { sourcePath: string; startMs: number; endMs: number };
const data = computed(() => node.data as { retake?: RetakeSelection; prompt: string; promptModel: PromptModel; model: string; duration?: number; resolution: string; ratio: string; mode: string; generateAudio: boolean; other: Record<string, unknown> });
data.value.prompt ??= "";
data.value.promptModel ??= [];
data.value.model ??= "";
data.value.resolution ??= "";
data.value.mode ??= "";
data.value.generateAudio ??= true;
data.value.ratio ??= "9:16";
data.value.other ??= {};
const { refList, referenceMentions, materialMentions, selectMaterialReference, selectAssetReference, setReferencePreview, removeReference } = useNodeReferences();
const models = shallowRef<NodeMediaModel[]>([]);
const modelsLoading = ref(false);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement>();
let disposed = false;
const deleting = ref(false);
const player = ref<InstanceType<typeof videoPlayer>>();
const actions = ref<InstanceType<typeof videoActions>>();
const videoRatio = ref(0);
let playerMeasuredRatio = false;
const videoSize = computed(() => {
  const ratio = videoRatio.value;
  if (!ratio) return;
  // ACT: 常见横竖比例保留真实画幅，限制极端比例的节点尺寸，画面由 contain 保持不变形。
  const width = Math.round(Math.min(640, Math.max(180, 240 * ratio)));
  return { width, height: Math.round(Math.min(320, width / ratio)) };
});
watch(videoRatio, async () => {
  await nextTick();
  updateNodeInternals();
});
let generationController: AbortController | undefined;
const generationState = useNodeGeneration(outputs, () => generationController?.abort(), { ai });
const { generating, pendingRecovery, cancelling } = generationState;
let generation: Promise<void> | undefined;
let modelsRequest: Promise<void> | undefined;
watch(generating, value => { if (!value && !disposed && !deleting.value && !models.value.length) void loadModels().catch(error => showNodeError(error, "模型读取失败")); });
// ACT: 供应商未声明视频比例范围，沿用界面的通用比例，具体支持范围由供应商校验。
const ratioOptions = ["16:9", "9:16", "1:1", "4:3", "3:4"];
const selectedModel = useNodeModelSelection(models, computed({ get: () => data.value.model, set: value => { data.value.model = value; } }));
const modelMemory = useNodeModelMemory("video");
useModelForm(data, selectedModel);
const retakeDuration = ref(0);
const retakeSource = computed(() => {
  if (!data.value.retake || refList.value.length !== 1) return;
  const source = refList.value[0];
  if (source?.dataType === "VIDEO") return source.value;
});
const retakeSourceUrl = files.useFileUrl(retakeSource, error => showNodeError(error, "原视频读取失败"));
const retakeSourceAccepted = computed(() => !!retakeSource.value && data.value.retake?.sourcePath === retakeSource.value.url);
const retakeHint = computed(() => {
  const selection = data.value.retake;
  if (!selection) return "";
  const capability = selectedModel.value?.retake;
  if (!capability) return modelsLoading.value ? "" : "当前没有选中支持片段重拍的模型。";
  if (!retakeSourceAccepted.value || !retakeDuration.value) return "";
  const length = selection.endMs - selection.startMs;
  if (retakeDuration.value < Math.ceil(capability.minSeconds * 1000)) return "原视频短于模型支持的最小片段时长。";
  if (!Number.isSafeInteger(selection.startMs) || !Number.isSafeInteger(selection.endMs)
    || selection.startMs < 0 || selection.endMs > retakeDuration.value
    || length < Math.ceil(capability.minSeconds * 1000) || length > Math.floor(capability.maxSeconds * 1000)) {
    return `请选择 ${capability.minSeconds}–${capability.maxSeconds} 秒且不超出原视频的区间。`;
  }
  return "";
});
const generateLabel = computed(() => generating.value ? "停止生成" : pendingRecovery.value ? "复查任务" : data.value.retake ? "重拍片段" : "生成视频");

watch(() => retakeSource.value?.url, () => { retakeDuration.value = 0; }, { flush: "sync" });
watch([retakeDuration, selectedModel], () => {
  if (retakeSourceAccepted.value && retakeDuration.value && !data.value.retake?.endMs && selectedModel.value?.retake) acceptRetakeSource();
});

function setRetakeRange(range: Pick<RetakeSelection, "startMs" | "endMs">) {
  const selection = data.value.retake;
  if (selection && retakeSourceAccepted.value && !generating.value) data.value.retake = { ...selection, ...range };
}

function acceptRetakeSource() {
  if (!retakeSource.value || !retakeDuration.value || generating.value) return;
  const minimum = Math.ceil((selectedModel.value?.retake?.minSeconds ?? 0) * 1000);
  data.value.retake = { sourcePath: retakeSource.value.url, startMs: 0, endMs: Math.min(retakeDuration.value, minimum) };
}
const selectedMode = computed(() => selectedModel.value?.mode?.find((item) => JSON.stringify(item) === data.value.mode) as NodeVideoRequest["mode"]);
const frameMode = computed(() => ["startEndRequired", "endFrameOptional", "startFrameOptional"].includes(String(selectedMode.value)));
const mediaCounts = computed(() => ({
  image: refList.value.filter((item) => item.dataType === "IMAGE").length,
  video: refList.value.filter((item) => item.dataType === "VIDEO").length,
  audio: refList.value.filter((item) => item.dataType === "AUDIO").length,
}));
const matchingModes = computed(() => getMatchingModes(selectedModel.value));
const validateShot = useShotBindings({
  busy: () => generating.value || pendingRecovery.value || uploading.value || deleting.value || !!data.value.retake,
  videoModes: image => getMatchingModes(selectedModel.value, { ...mediaCounts.value, image }),
});

function getMatchingModes(choice?: NodeMediaModel, counts = mediaCounts.value) {
  return (choice?.mode ?? []).filter((mode) => {
    const { image, video, audio } = counts;
    if (Array.isArray(mode)) return image + video + audio > 0 && Object.entries(counts).every(([type, count]) =>
      count <= Number(mode.find((item) => item.startsWith(`${type}Reference:`))?.split(":")[1] ?? 0)
    );
    if (mode === "text") return image + video + audio === 0;
    if (video || audio) return false;
    if (mode === "singleImage") return image === 1;
    if (mode === "startEndRequired") return image === 2;
    return ["endFrameOptional", "startFrameOptional"].includes(mode) && image >= 1 && image <= 2;
  });
}

function getDurations(choice: NodeMediaModel) {
  return [...new Set((choice.durationResolutionMap ?? []).flatMap((item) => item.duration))].sort((a, b) => a - b);
}

function getResolutions(choice: NodeMediaModel, duration?: number) {
  // ACT: 当前视频分辨率使用 p 单位；出现其他单位时再统一换算。
  return [...new Set((choice.durationResolutionMap ?? []).filter((item) => item.duration.includes(duration!)).flatMap((item) => item.resolution))]
    .sort((left, right) => (Number.parseFloat(left) || Infinity) - (Number.parseFloat(right) || Infinity));
}
// ACT: 引用改变时只替换不适用的模式；普通媒体优先作为参考，避免自动变成首尾帧。
watch([selectedModel, matchingModes, () => data.value.mode], ([choice, matches]) => {
  if (!choice || data.value.retake || matches.some((item) => JSON.stringify(item) === data.value.mode)) return;
  const modes = choice.mode ?? [];
  const mode = matches.find(Array.isArray) ?? matches.find((item) => item === "singleImage")
    ?? matches.find((item) => item === "endFrameOptional") ?? matches[0]
    ?? modes.find((item) => JSON.stringify(item) === data.value.mode) ?? modes.find(Array.isArray) ?? modes[0];
  data.value.mode = mode === undefined ? "" : JSON.stringify(mode);
}, { flush: "sync" });
// ACT: 参数在节点内归一化，未选中、未挂载底部设置时也可由 Agent 直接生成。
watch([selectedModel, () => data.value.duration], ([choice]) => {
  if (!choice || data.value.retake) return;
  const durations = getDurations(choice);
  if (!durations.includes(data.value.duration!)) data.value.duration = durations[0];
  const resolutions = getResolutions(choice, data.value.duration);
  if (!resolutions.includes(data.value.resolution)) data.value.resolution = resolutions[0] ?? "";
  if (!ratioOptions.includes(data.value.ratio)) data.value.ratio = "9:16";
  if (choice.audio !== "optional") data.value.generateAudio = choice.audio === true;
}, { flush: "sync" });
const modelGroups = computed(() => groupNodeModels(models.value));
function getGenerationPrompt(prompt: string, references = refList.value) {
  return [
    prompt.trim(),
    ...references.flatMap((item, index) => (item.dataType === "STRING" && item.value?.trim() ? [`参考 ${index + 1}：\n${item.value.trim()}`] : [])),
  ]
    .filter(Boolean)
    .join("\n\n");
}
const generationPrompt = computed(() => data.value.retake ? data.value.prompt.trim() : getGenerationPrompt(data.value.prompt));
const generationInput = computed(() => getGenerationInput(data.value.prompt));

function getGenerationInput(prompt: string): Omit<NodeVideoRequest, "directory"> | undefined {
  const choice = selectedModel.value;
  if (!choice) return;
  if (data.value.retake) {
    const source = retakeSource.value;
    if (!choice.retake || !source || !retakeSourceAccepted.value || !retakeDuration.value || retakeHint.value || !prompt.trim()) return;
    const { startMs, endMs } = data.value.retake;
    return {
      ...getNodeModelIdentity(choice),
      prompt: prompt.trim(),
      other: Object.keys(data.value.other).length ? { ...data.value.other } : undefined,
      outputDirectory: `assets/${id}`,
      retake: { source: { path: source.url, mimeType: source.mimeType }, startMs, endMs },
    };
  }
  const references = refList.value;
  const images: NonNullable<NodeVideoRequest["images"]> = [];
  const videos: NonNullable<NodeVideoRequest["videos"]> = [];
  const audios: NonNullable<NodeVideoRequest["audios"]> = [];
  const referenceOrder: NonNullable<NodeVideoRequest["referenceOrder"]> = references.map(item => {
    if (item.dataType === "IMAGE" && item.value) {
      const index = images.push({ path: item.value.url, mimeType: item.value.mimeType }) - 1;
      return { type: "image", index };
    }
    if (item.dataType === "VIDEO" && item.value) {
      const index = videos.push({ path: item.value.url, mimeType: item.value.mimeType }) - 1;
      return { type: "video", index };
    }
    if (item.dataType === "AUDIO" && item.value) {
      const index = audios.push({ path: item.value.url, mimeType: item.value.mimeType }) - 1;
      return { type: "audio", index };
    }
    return { type: "text" };
  });
  const firstFrame = frameMode.value && (selectedMode.value !== "startFrameOptional" || images.length > 1) ? images[0] : undefined;
  const lastFrame = frameMode.value ? images[selectedMode.value === "startFrameOptional" && images.length === 1 ? 0 : 1] : undefined;
  return {
    ...getNodeModelIdentity(choice),
    prompt: getGenerationPrompt(prompt, references),
    mode: selectedMode.value,
    duration: data.value.duration,
    resolution: data.value.resolution || undefined,
    ratio: data.value.ratio,
    generateAudio: choice.audio === "optional" ? data.value.generateAudio : choice.audio === true,
    other: Object.keys(data.value.other).length ? { ...data.value.other } : undefined,
    outputDirectory: `assets/${id}`,
    images: frameMode.value ? undefined : images,
    firstFrame,
    lastFrame,
    videos,
    audios,
    referenceOrder: referenceOrder.map(reference => frameMode.value && reference.type === "image"
      ? { type: reference.index === 0 && firstFrame ? "firstFrame" : "lastFrame" } : reference),
  };
}
const outputFile = computed(() => outputs.value.video?.dataType === "VIDEO" ? outputs.value.video.value : undefined);
const { getSelectedNodes } = useCanvasFlow();
const previewElement = ref<HTMLElement>();
const previewRequested = ref(false);
const playRequested = ref(false);
const previewVisible = ref<boolean>();
const previewPoster = ref("");
const previewTime = ref(0);
const previewFailed = ref(false);
const previewInUse = computed(() => !!(player.value?.playing || player.value?.capturing || player.value?.fullscreen));
const wantsPreview = computed(() => !!outputFile.value && (previewRequested.value || (node.selected && getSelectedNodes.value.length === 1)));
const previewFile = computed(() => !previewFailed.value && (previewInUse.value || (wantsPreview.value && previewVisible.value)) ? outputFile.value : undefined);
const previewUrl = files.useFileUrl(previewFile, error => {
  previewFailed.value = true;
  playRequested.value = false;
  showNodeError(error, "视频读取失败");
});
const previewLoading = computed(() => !!previewFile.value && !previewUrl.value);
const previewLabel = computed(() => previewLoading.value ? "正在加载视频…" : previewFailed.value ? "重试播放视频" : "播放视频");

function openPreview() {
  previewFailed.value = false;
  previewRequested.value = true;
  playRequested.value = true;
}

// ACT: 只追踪已经请求预览或正在使用的节点。离屏释放播放器，不卸载节点运行时。
watch([previewElement, () => wantsPreview.value || previewInUse.value], ([element, active], _previous, onCleanup) => {
  previewVisible.value = undefined;
  if (!element || !active) return;
  if (typeof IntersectionObserver === "undefined") {
    previewVisible.value = true;
    return;
  }
  const observer = new IntersectionObserver(([entry]) => {
    previewVisible.value = entry?.isIntersecting ?? false;
  }, { rootMargin: "160px" });
  observer.observe(element);
  onCleanup(() => observer.disconnect());
}, { flush: "post" });
watch([previewVisible, previewInUse], ([visible, inUse]) => {
  if (visible === false && !inUse) {
    previewRequested.value = false;
    playRequested.value = false;
  }
});
watch(() => node.selected, selected => {
  if (!selected) {
    previewRequested.value = false;
    playRequested.value = false;
  }
});
watch([outputFile, previewReady], async ([file, ready], _previous, onCleanup) => {
  previewPoster.value = "";
  if (!file || !ready) return;
  const controller = new AbortController();
  let url = "";
  onCleanup(() => {
    controller.abort();
    if (url) URL.revokeObjectURL(url);
  });
  try {
    const poster = await files.getWorkspaceFiles().readVideoPoster?.(file.url, controller.signal);
    if (poster && !controller.signal.aborted) previewPoster.value = url = URL.createObjectURL(poster);
  } catch { /* 封面可选；读取失败仍允许打开原视频。 */ }
}, { immediate: true });
watch(previewFile, (file, previous) => {
  if (!file && previous === outputFile.value && player.value) previewTime.value = player.value.currentTime;
});
watch(outputFile, () => {
  previewTime.value = 0;
  previewFailed.value = false;
  playRequested.value = false;
  playerMeasuredRatio = false;
  videoRatio.value = 0;
}, { flush: "sync" });

onMounted(() => {
  window.addEventListener("vidora:plugin-installed", refreshProviderModels);
  window.addEventListener("vidora:provider-config-changed", refreshProviderModels);
  void loadModels().catch(error => { if (!disposed) showNodeError(error, "模型读取失败"); });
});
onScopeDispose(() => {
  disposed = true;
  window.removeEventListener("vidora:plugin-installed", refreshProviderModels);
  window.removeEventListener("vidora:provider-config-changed", refreshProviderModels);
  generationController?.abort();
});

async function refreshProviderModels(event?: Event) {
  if (event?.type === "vidora:plugin-installed" && (event as CustomEvent<{ type?: string }>).detail?.type !== "provider") return;
  try {
    await generation;
    if (!disposed && !deleting.value) await loadModels();
  } catch (error) {
    if (!disposed) showNodeError(error, "模型读取失败");
  }
}

async function replaceOutput(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || generating.value || deleting.value || uploading.value || disposed) return;
  const mimeType = getMediaMimeType(file);
  if (!mimeType.startsWith("video/")) return void showNodeError("请选择视频文件", "视频替换失败");
  if (!file.size || file.size > 100 * 1024 * 1024) return void showNodeError("视频不能为空且不能超过 100 MB", "视频替换失败");
  uploading.value = true;
  try {
    const workspace = files.getWorkspaceFiles();
    const url = await files.uploadFile(file);
    if (disposed) {
      await workspace.remove(url);
      return;
    }
    // ACT: 保留历史输出文件，避免破坏撤销记录和复制节点的引用。
    outputs.value.video = { dataType: "VIDEO", value: { url, mimeType } };
  } catch (error) {
    showNodeError(error, "视频替换失败");
  } finally {
    uploading.value = false;
  }
}

function loadModels() {
  if (modelsRequest) return modelsRequest;
  modelsLoading.value = true;
  modelsRequest = ai.getMediaModels().then((items) => {
    if (disposed || generating.value || deleting.value) return;
    models.value = items.filter(item => item.type === "video" && (data.value.retake ? !!item.retake : !item.retake?.only));
    // ACT: 只给空配置选默认模型（优先上次手动选择的），保留暂时不可用的旧选择及其参数。
    if (!data.value.model) {
      const choice = (!data.value.retake ? findNodeModel(models.value, modelMemory.get()) : undefined) ?? modelGroups.value[0]?.models[0];
      data.value.model = choice ? getNodeModelKey(choice) : "";
    }
  }).finally(() => {
    modelsLoading.value = false;
    modelsRequest = undefined;
  });
  return modelsRequest;
}

function selectModel(value: string) {
  data.value.model = value;
  if (value && !data.value.retake) modelMemory.set(value);
}

async function startGeneration(shotId?: string) {
  if (cancelling.value) throw new Error("任务正在取消，请稍后重试");
  if (generating.value) throw new Error("视频正在生成，请等待完成");
  if (uploading.value) throw new Error("视频正在替换，请等待完成");
  if (deleting.value) throw new Error("节点正在删除");
  if (pendingRecovery.value) {
    generation = generationState.resume().catch(error => showNodeError(error, "视频任务复查失败"));
    return { status: "generating" };
  }
  const choice = selectedModel.value;
  // ACT: 提交时按稳定 ID 解析，避免依赖编辑器挂载及异步重排同步。
  const references = referenceMentions.value;
  const prompt = !data.value.retake && data.value.promptModel.length ? getPromptText(data.value.promptModel, referenceId => {
    const value = references.find(reference => reference.id === referenceId)?.value;
    if (value === undefined) throw new Error("提示词引用的素材已失效，请重新选择引用");
    return value;
  }) : data.value.prompt;
  const input = getGenerationInput(prompt);
  if (data.value.retake && !input) throw new Error(retakeHint.value || "请确认原视频、重拍区间和提示词");
  if (!choice || !input) throw new Error("请先选择视频模型");
  if (!input.prompt) throw new Error("请输入生成提示词");
  if (!data.value.retake) {
    if (refList.value.some(item => item.value === undefined)) throw new Error("引用节点暂无内容，请先补充引用内容");
    for (const match of input.prompt.matchAll(/\{\{ref (\d+)\}\}/g)) {
      const reference = refList.value[Number(match[1]) - 1];
      if (reference?.dataType === "STRING" && !reference.value?.trim()) throw new Error(`参考 ${match[1]} 的文本为空，请补充内容或移除提示词中的引用`);
    }
    if (choice.mode?.length && !matchingModes.value.length) throw new Error("当前模型没有适合这些参考素材的生成模式，请更换模型或调整引用");
    validateShot(input, shotId);
  }
  const workspace = files.getWorkspaceFiles();
  const controller = new AbortController();
  generationController = controller;
  // ACT: 工具立即返回；任务身份先保存，卸载只停止等待，重新打开后复查。
  generation = generationState.run(() => workspace
    .list()
    .then(({ directory }) => {
      controller.signal.throwIfAborted();
      if (!input.retake) validateShot(input, shotId);
      return generationState.generate("video", { ...input, directory }, controller.signal);
    })
    .then(([result]) => {
      controller.signal.throwIfAborted();
      if (!result) throw new Error("供应商未返回视频");
      outputs.value.video = { dataType: "VIDEO", value: { url: result.path, mimeType: result.mimeType } };
      const [width, height] = (input.ratio ?? "").split(":").map(Number);
      if (width && height) setVideoRatio(width, height);
    }))
    .catch((error) => showNodeError(error, "视频生成失败"))
    .finally(() => {
      generationController = undefined;
    });
  return { status: "generating" };
}

nodeEvent.on("save", (reason) => {
  if (reason === "reload" && (generating.value || uploading.value || deleting.value)) throw new Error("视频处理中，请完成后再刷新节点");
});
nodeEvent.on("delete", async () => {
  if (uploading.value) throw new Error("视频正在替换，请稍后删除节点");
  deleting.value = true;
  try {
    await generationState.cancel(false);
    await generation;
    await files.removeNodeFiles();
  } finally {
    deleting.value = false;
  }
});

function setVideoRatio(width: number, height: number) {
  const ratio = width / height;
  if (width > 0 && height > 0 && Number.isFinite(ratio)) videoRatio.value = ratio;
}

function resizeFromPoster(event: Event) {
  const image = event.currentTarget as HTMLImageElement;
  if (!playerMeasuredRatio && image.src === previewPoster.value) setVideoRatio(image.naturalWidth, image.naturalHeight);
}

function resizeVideo(event: Event) {
  const video = event.currentTarget as HTMLVideoElement;
  if (!video.videoWidth || !video.videoHeight) return;
  playerMeasuredRatio = true;
  setVideoRatio(video.videoWidth, video.videoHeight);
}

function getConfig() {
  return {
    config: {
      providerId: selectedModel.value?.providerId ?? "",
      modelId: selectedModel.value?.modelId ?? "",
      duration: data.value.duration,
      resolution: data.value.resolution,
      ratio: data.value.ratio,
      mode: selectedMode.value,
      generateAudio: data.value.generateAudio,
      shotBinding: node.data.shotBinding,
      other: data.value.other,
    },
    models: models.value,
    ratios: ratioOptions,
    matchingModes: matchingModes.value,
  };
}

nodeTools.register({
  name: "getConfig",
  description: "读取此视频生成节点的当前配置、自定义配置 other、可选视频模型能力、通用比例及适合当前引用的模式，models 中的 rules 声明自定义字段，不含密钥；时长与分辨率须符合 durationResolutionMap",
  parameters: z.strictObject({}),
  async execute(_args, { signal }) {
    signal?.throwIfAborted();
    await loadModels();
    signal?.throwIfAborted();
    return getConfig();
  },
});

nodeTools.register({
  name: "setConfig",
  description: "修改此视频生成节点的模型、时长、分辨率、比例、模式、声音或自定义配置 other；先用 getConfig 查询能力，providerId 与 modelId 必须同时提供；other 按目标模型 rules 的 field 和值要求填写，仅更新传入字段，其余保留，切换模型时使用新模型默认值；mode 使用返回的原始字符串或数组，须匹配当前引用；不修改提示词、不启动生成",
  parameters: z.strictObject({
    providerId: z.string().min(1).optional(),
    modelId: z.string().min(1).optional(),
    duration: z.number().positive().optional(),
    resolution: z.string().min(1).optional(),
    ratio: z.enum(ratioOptions).optional(),
    mode: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]).optional(),
    generateAudio: z.boolean().optional(),
    other: z.record(z.string(), z.json()).optional(),
  }).refine((args) => (args.providerId === undefined) === (args.modelId === undefined), "providerId 与 modelId 必须同时提供"),
  async execute(args, { signal }) {
    if (data.value.retake) throw new Error("请在画布重拍面板中修改片段配置");
    signal?.throwIfAborted();
    if (generating.value || deleting.value) throw new Error("节点正在生成或删除，请稍后修改配置");
    await loadModels();
    signal?.throwIfAborted();
    if (generating.value || deleting.value) throw new Error("节点正在生成或删除，请稍后修改配置");
    const choice = args.modelId === undefined ? selectedModel.value
      : findNodeModel(models.value, { providerId: args.providerId ?? "", modelId: args.modelId });
    if (!choice) throw new Error("请选择 getConfig 返回的有效视频模型");
    const durations = getDurations(choice);
    if (args.duration !== undefined && !durations.includes(args.duration)) throw new Error(`当前模型不支持时长 ${args.duration}，可选：${durations.join("、")}`);
    const duration = args.duration ?? (durations.includes(data.value.duration!) ? data.value.duration : durations[0]);
    const resolutions = getResolutions(choice, duration);
    if (args.resolution !== undefined && !resolutions.includes(args.resolution)) throw new Error(`当前时长不支持分辨率 ${args.resolution}，可选：${resolutions.join("、")}`);
    const resolution = args.resolution ?? (resolutions.includes(data.value.resolution) ? data.value.resolution : resolutions[0] ?? "");
    if (args.mode !== undefined && !getMatchingModes(choice).some((item) => JSON.stringify(item) === JSON.stringify(args.mode))) throw new Error("所选模式不受当前模型支持或不适用于当前引用，请根据模型能力及已连接素材选择");
    if (args.generateAudio !== undefined && choice.audio !== "optional" && args.generateAudio !== (choice.audio === true)) throw new Error("当前模型不支持切换声音，请查看 getConfig 返回的 audio 能力");
    const other = getModelFormValues(choice, choice === selectedModel.value ? data.value.other : {}, args.other);
    data.value.model = getNodeModelKey(choice);
    data.value.duration = duration;
    data.value.resolution = resolution;
    if (args.ratio !== undefined) data.value.ratio = args.ratio;
    if (args.mode !== undefined) data.value.mode = JSON.stringify(args.mode);
    if (args.generateAudio !== undefined) data.value.generateAudio = args.generateAudio;
    data.value.other = other;
    return getConfig();
  },
});

nodeTools.register({
  name: "setPrompt",
  description: "修改此节点的视频生成提示词，仅接收 prompt，支持 {{ref 1}} 等参考标记；时长 duration、分辨率等配置须先用 node:getConfig 查询能力，再单独调用 node:setConfig；不启动生成",
  parameters: z.strictObject({ prompt: z.string() }),
  execute({ prompt: value }) {
    if (data.value.retake) throw new Error("请在画布重拍面板中修改提示词");
    if (deleting.value) throw new Error("节点正在删除，请稍后修改");
    data.value.prompt = value;
    data.value.promptModel = value.split("\n").map((text) => [{ type: "Write", text }]);
    return { prompt: value };
  },
});

nodeTools.register({
  name: "generateVideo",
  description: "启动此节点的后台视频生成，使用当前提示词、模型、模式、时长、分辨率、比例和参考素材；立即返回已开始，用 getGenerationStatus 查询完成结果，cancelGeneration 停止生成",
  parameters: z.strictObject({ shotId: z.string().trim().min(1).max(128).optional().describe("短剧视频必传 bindShot 使用的镜号，普通生成省略") }),
  execute({ shotId }, { signal }) {
    signal?.throwIfAborted();
    if (data.value.retake) throw new Error("请在画布确认区间后手动重拍");
    return startGeneration(shotId);
  },
});
</script>

<style scoped lang="scss">
.videoContent {
  .nodeSkeleton.resized & {
    height: 100%;
    min-height: 0;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    --nodeMediaHeight: 100%;

    .videoEmpty, .videoCover { min-height: 0; height: 100%; }
  }

  position: relative;
  --nodeMediaHeight: var(--videoDisplayHeight, 240px);
  display: grid;
  place-items: center;
  min-height: 144px;
  overflow: hidden;
  border-radius: var(--el-border-radius-base);

  .videoEmpty {
    display: grid;
    place-items: center;
    min-height: 144px;
    color: var(--el-text-color-placeholder);
  }

  .videoCover {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: var(--nodeMediaHeight, 240px);
    padding: 0;
    border: 0;
    background: var(--el-fill-color);
    color: var(--el-text-color-primary);
    cursor: pointer;

    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
    &:disabled { cursor: wait; }

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .previewControl {
      position: relative;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 1.5px solid currentColor;
      border-radius: 50%;

      @media (prefers-reduced-motion: reduce) {
        .el-icon { animation: none; }
      }
    }

    &.hasPoster .previewControl {
      color: var(--el-color-white);
      filter: drop-shadow(0 0 1px var(--el-color-black));
    }
  }

  :deep(.el-loading-mask) {
    pointer-events: none;
  }

}

.promptCard {
  border-color: var(--el-border-color);
  border-radius: var(--ui-radius-large, 12px);
  background: var(--el-bg-color-overlay);
  box-shadow: 0 4px 16px rgb(0 0 0 / 10%);
  .referenceHint {
    margin: 8px 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .promptFooter {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 7px;
    flex-wrap: wrap;

    .modelSelect {
      flex: 1 1 180px;
      max-width: 280px;
      min-width: 0;

      &:deep(.el-select__wrapper) {
        gap: 6px;
        padding: 0;
        box-shadow: none;
        background: transparent;
      }
    }

    .generationActions {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-left: auto;
      .generationState { font-size: 11px; color: var(--el-text-color-secondary); white-space: nowrap; }

      .sendButton {
        width: 32px;
        height: 32px;
        margin-left: 0;
        padding: 0;
        border-radius: var(--ui-radius, 8px);
        &.el-button--primary:not(.is-disabled) {
          --el-button-text-color: var(--vidora-primary-ink, var(--el-color-white));
          --el-button-hover-text-color: var(--vidora-primary-ink, var(--el-color-white));
        }
      }
    }
  }
}
</style>
