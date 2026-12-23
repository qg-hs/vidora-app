<template>
  <div class="homePanel" :class="{ emptyHome: !recentProjects.length }">
    <header class="homeHeader">
      <h1>今天要做点什么？</h1>
      <el-button :icon="IconFolderOpen" :disabled="disabled" @click="emit('create')">打开本地项目</el-button>
    </header>
    <div class="homeSections">
      <section class="creationPanel" aria-label="创建项目">
        <h2>新建创作</h2>
        <div class="creationStage" :class="{ motionPaused }">
          <div class="creationArtwork" aria-hidden="true">
            <div class="filmWall">
              <div v-for="(frames, reelIndex) in filmReels" :key="reelIndex" class="filmReel">
                <div class="filmTrack">
                  <div v-for="copy in 2" :key="copy" class="filmGroup">
                    <div v-for="(shot, frameIndex) in frames" :key="frameIndex" class="filmFrame" :style="{ backgroundPosition: `${shot % 3 * 50}% ${Math.floor(shot / 3) * 50}%` }" />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="creationCard">
            <el-card class="promptCard" :class="{ draggingAttachments }" shadow="never" @dragenter.capture="dragEnterAttachments" @dragover.capture="dragOverAttachments" @dragleave.capture="dragLeaveAttachments" @drop.capture="dropAttachments">
              <div v-if="draggingAttachments" class="attachmentDropOverlay" role="status" aria-live="polite">
                <icon-paperclip :size="20" aria-hidden="true" />
                <strong>松开添加附件</strong>
                <span>图片、视频、文档或代码文件</span>
              </div>
              <input ref="attachmentInput" type="file" :accept="attachmentAccept" multiple hidden :disabled="disabled" @change="selectAttachments" />
              <attachmentList v-if="promptAttachments.length" class="promptAttachments" :attachments="promptAttachments" removable restorable :disabled="disabled" @remove="promptAttachments.splice($event, 1)" @restore="restoreAttachment" />
              <el-input ref="promptInput" v-model="prompt" type="textarea" :autosize="{ minRows: 3, maxRows: 8 }" resize="none" :disabled="disabled" :placeholder="promptPlaceholder" aria-label="创作描述" @paste.capture="pasteAttachments" />
              <template #footer>
                <div class="composerFooter">
                  <div class="composerTools">
                    <el-button class="attachmentButton" text :icon="IconPaperclip" :disabled="disabled" aria-label="添加附件" title="添加附件" @click="attachmentInput?.click()" />
                    <workspacePicker ref="promptWorkspacePicker" v-model="workspaceDirectory" :disabled="disabled" />
                  </div>
                  <modelPopover v-model="selectedModel" v-model:reasoningEffort="reasoningEffort" class="modelSelect" :disabled="disabled" />
                </div>
              </template>
            </el-card>
            <p v-if="!workspaceDirectory" class="workspaceHint" role="status"><icon-info-circle :size="16" /> 请先选择一个空文件夹作为工作目录，画布和素材会保存在这里。</p>
            <div class="creationActions">
              <el-button text :icon="IconPlus" :disabled="disabled" @click="emit('createBlank')">新建空白项目</el-button>
              <el-button type="primary" :loading="loading || choosingDirectory" :disabled="disabled" @click="submit">开始创作 <icon-arrow-right :size="17" /></el-button>
            </div>
          </div>
        </div>
      </section>
      <section v-if="recentProjects.length" class="previewSection" aria-labelledby="homeProjectsTitle">
        <div class="sectionHeader">
          <h2 id="homeProjectsTitle">继续创作</h2>
          <el-button text @click="emit('showSection', 'projects')">查看全部项目 <icon-chevron-right :size="16" /></el-button>
        </div>
        <div class="recentGrid">
          <button v-for="project in recentProjects" :key="project.directory" type="button" class="recentCard" :disabled="disabled" @click="emit('open', project)">
            <projectCover :directory="project.directory" />
            <span class="recentDetails">
              <span class="recentInfo">
                <strong>{{ project.name }}</strong>
                <small>最近打开 · {{ new Date(project.lastOpenedAt).toLocaleString(locale, { hour12: false }) }}</small>
              </span>
              <icon-arrow-up-right :size="17" aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>
      <div v-else class="emptyRecent"><icon-folder :size="16" /> <span>暂无最近打开的项目</span><el-button text @click="emit('showSection', 'projects')">查看项目 <icon-chevron-right :size="15" /></el-button></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { locale, translate } from "@vidora/i18n/vue";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { ElMessage, type InputInstance } from "element-plus";
import { getReadableFileMimeType, readableFileAccept } from "@vidora/server/documentFormats";
import { IconFolderOpen, IconPaperclip, IconPlus } from "@tabler/icons-vue";
import modelPopover from "@/components/modelPopover.vue";
import attachmentList from "@/components/agent/attachmentList.vue";
import { createPastedTextFile, readTextAttachment } from "@/components/agent/textAttachments";
import type { AgentAttachment } from "@/components/agent/types";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import workspacePicker from "@/pages/home/workspacePicker.vue";
import projectCover from "../projects/projectCover.vue";

const props = defineProps<{ active: boolean; disabled: boolean; loading: boolean }>();
const emit = defineEmits<{
  // 新建项目卡片不传请求，由外壳选择文件夹新建或打开。
  create: [request?: { directory: string; prompt: string; attachments: AgentAttachment[]; model: string; reasoningEffort: string }];
  createBlank: [];
  open: [project: Project];
  showSection: [section: string];
}>();
const workspaceStore = useWorkspaceStore();
const recentProjects = computed(() => [...workspaceStore.projectList].sort((left, right) => right.lastOpenedAt - left.lastOpenedAt).slice(0, 3));
const promptWorkspacePicker = ref<InstanceType<typeof workspacePicker>>();
const workspaceDirectory = ref("");
const selectedModel = ref("");
const reasoningEffort = ref("");
const prompt = ref("");
const promptInput = ref<InputInstance>();
const promptAttachments = ref<AgentAttachment[]>([]);
const attachmentInput = ref<HTMLInputElement>();
const attachmentAccept = `image/*,video/*,${readableFileAccept}`;
const draggingAttachments = ref(false);
const choosingDirectory = ref(false);
const filmReels = [[6, 0, 8], [4, 1, 3], [7, 5, 2], [1, 8, 7], [5, 3, 0]].map(shots => [...shots, ...shots, ...shots]);
let attachmentDragDepth = 0;
const placeholderPhrases = [
  "描述你想创作的内容，让灵感从这里开始…",
  "把一个故事灵感，变成一段精彩的短片…",
  "为你的主角设计独特的外形和性格…",
  "创作一段雨夜街头的电影感镜头…",
  "把这段文字拆解成连贯的分镜画面…",
  "为一场奇幻冒险生成场景和角色…",
  "为你的画面配上一段合适的音乐…",
  "写一段温暖的旁白，讲述这个故事…",
  "设计一支富有想象力的产品宣传片…",
  "从一句话开始，搭建你的创作工作流…",
];
const promptPlaceholder = ref(translate(placeholderPhrases[0]!));
const focused = ref(document.hasFocus());
const pageVisible = ref(!document.hidden);
const motionPaused = computed(() => !props.active || !focused.value || !pageVisible.value || props.disabled || props.loading || draggingAttachments.value || choosingDirectory.value);
const onWindowFocus = () => { focused.value = true; };
const onWindowBlur = () => { focused.value = false; };
const onVisibilityChange = () => { pageVisible.value = !document.hidden; };

onMounted(() => {
  window.addEventListener("dragend", clearAttachmentDrag, true);
  window.addEventListener("drop", clearAttachmentDrag, true);
  window.addEventListener("blur", clearAttachmentDrag);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("focus", onWindowFocus);
  document.addEventListener("visibilitychange", onVisibilityChange);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let phraseIndex = 0;
  watch([() => !!prompt.value, locale, motionPaused], ([hasInput, , paused], _previous, onCleanup) => {
    if (paused || reduceMotion) {
      promptPlaceholder.value = translate(placeholderPhrases[0]!);
      return;
    }
    if (hasInput) return;
    const segmenter = new Intl.Segmenter(locale.value, { granularity: "grapheme" });
    const phrases = placeholderPhrases.map(phrase => [...segmenter.segment(translate(phrase))].map(part => part.segment));
    let characterCount = phrases[phraseIndex]!.length;
    let deleting = true;
    let timer: ReturnType<typeof setTimeout>;
    promptPlaceholder.value = phrases[phraseIndex]!.join("");

    function typePlaceholder() {
      const phrase = phrases[phraseIndex]!;
      characterCount += deleting ? -1 : 1;
      promptPlaceholder.value = phrase.slice(0, characterCount).join("");
      let delay = deleting ? 35 : 85;
      if (characterCount === phrase.length) {
        deleting = true;
        delay = 1800;
      } else if (deleting && characterCount === 1) {
        deleting = false;
        characterCount = 0;
        phraseIndex = (phraseIndex + 1) % placeholderPhrases.length;
        delay = 300;
      }
      timer = setTimeout(typePlaceholder, delay);
    }

    timer = setTimeout(typePlaceholder, 1800);
    onCleanup(() => clearTimeout(timer));
  }, { immediate: true });
});

onUnmounted(() => {
  window.removeEventListener("dragend", clearAttachmentDrag, true);
  window.removeEventListener("drop", clearAttachmentDrag, true);
  window.removeEventListener("blur", clearAttachmentDrag);
  window.removeEventListener("blur", onWindowBlur);
  window.removeEventListener("focus", onWindowFocus);
  document.removeEventListener("visibilitychange", onVisibilityChange);
});
watch(() => props.disabled, disabled => {
  if (disabled) clearAttachmentDrag();
}, { flush: "sync" });

async function submit() {
  if (props.disabled || choosingDirectory.value) return;
  if (!workspaceDirectory.value) {
    choosingDirectory.value = true;
    try {
      const directory = await promptWorkspacePicker.value?.chooseDirectory();
      if (!directory || props.disabled) return;
      workspaceDirectory.value = directory;
    } finally { choosingDirectory.value = false; }
  }
  emit("create", { directory: workspaceDirectory.value, prompt: prompt.value, attachments: [...promptAttachments.value], model: selectedModel.value, reasoningEffort: reasoningEffort.value });
}

function pasteAttachments(event: ClipboardEvent) {
  if (props.disabled) return;
  try {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (!files.length) {
      const file = createPastedTextFile(event.clipboardData?.getData("text/plain") ?? "");
      if (file) files.push(file);
    }
    if (!files.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    addAttachments(files);
  } catch (error) {
    event.preventDefault();
    event.stopImmediatePropagation();
    ElMessage.error(error instanceof Error ? error.message : "添加附件失败，请重试");
  }
}

function selectAttachments(event: Event) {
  const input = event.target as HTMLInputElement;
  addAttachments(Array.from(input.files ?? []));
  input.value = "";
}

function clearAttachmentDrag() {
  attachmentDragDepth = 0;
  draggingAttachments.value = false;
}

function dragEnterAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  if (props.disabled) return clearAttachmentDrag();
  attachmentDragDepth++;
  draggingAttachments.value = true;
}

function dragOverAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = props.disabled ? "none" : "copy";
  if (props.disabled) return clearAttachmentDrag();
  attachmentDragDepth = Math.max(1, attachmentDragDepth);
  draggingAttachments.value = true;
}

function dragLeaveAttachments(event: DragEvent) {
  if (!draggingAttachments.value) return;
  attachmentDragDepth = Math.max(0, attachmentDragDepth - 1);
  const target = event.currentTarget;
  if (!attachmentDragDepth || (target instanceof Node && event.relatedTarget instanceof Node && !target.contains(event.relatedTarget))) clearAttachmentDrag();
}

function dropAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  clearAttachmentDrag();
  addAttachments(Array.from(event.dataTransfer.files));
}

function addAttachments(files: File[]) {
  if (props.disabled) return;
  for (const file of files) {
    const readableMimeType = getReadableFileMimeType(file.name, file.type);
    const mimeType = readableMimeType ?? file.type.split(";")[0]!.trim().toLowerCase();
    if (!readableMimeType && !/^(image|video)\//.test(mimeType)) {
      ElMessage.warning("只支持图片、视频和受支持的文本或文档文件");
      continue;
    }
    if (!file.size || file.size > 100 * 1024 * 1024) {
      ElMessage.warning("附件不能为空且不能超过 100 MB");
      continue;
    }
    if (mimeType === "text/plain" && file.size > 400000) {
      ElMessage.warning("文本附件不能超过 400 KB（400000 字节），请缩减内容后重试。");
      continue;
    }
    if (promptAttachments.value.length >= 20) {
      ElMessage.warning("每条消息最多添加 20 个附件");
      break;
    }
    promptAttachments.value.push({ name: file.name, path: "", mimeType, file });
  }
}

async function restoreAttachment(index: number) {
  const attachment = promptAttachments.value[index];
  if (attachment?.mimeType !== "text/plain" || props.disabled) return;
  try {
    const text = await readTextAttachment(attachment);
    const currentIndex = promptAttachments.value.indexOf(attachment);
    if (currentIndex < 0 || props.disabled) return;
    prompt.value += `${prompt.value ? "\n" : ""}${text}`;
    promptAttachments.value.splice(currentIndex, 1);
    await nextTick();
    promptInput.value?.focus();
    promptInput.value?.textarea?.setSelectionRange(prompt.value.length, prompt.value.length);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "取回文本失败，请重试");
  }
}
</script>

<style lang="scss" scoped>
.homePanel {
  max-width: 1080px;
  margin: 8px auto 0;

  .homeHeader {
    display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px;
    h1 { font-size: clamp(25px, 2.5vw, 34px); font-weight: 650; letter-spacing: -.025em; margin: 0; }
  }
  .homeSections { display: flex; flex-direction: column; gap: 26px; }
  h2 { margin: 0; font-size: 17px; font-weight: 600; }
  .creationPanel {
    min-width: 0;
    > h2 { margin-bottom: 12px; }
    .creationStage {
      position: relative;
      isolation: isolate;
      display: grid;
      align-items: end;
      justify-items: center;
      min-width: 0;
      min-height: 365px;
      padding: 128px 22px 20px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--ui-radius-large);
      background: color-mix(in srgb, #111514 95%, var(--el-color-primary));

      .creationArtwork {
        position: absolute;
        inset: 0;
        overflow: hidden;
        border-radius: inherit;
        pointer-events: none;

        &::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(180deg, #0a0c0c08 0%, #0a0c0c22 22%, #0a0c0c88 58%, #0a0c0ce8 100%),
            linear-gradient(90deg, #0b101024, transparent 30%, transparent 70%, #0b101024);
        }

        .filmWall {
          position: absolute;
          top: -51%;
          left: -9%;
          width: 118%;
          height: 185%;
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 10px;
          transform: rotate(-11deg);

          .filmReel {
            min-width: 0;

            .filmTrack {
              display: flex;
              flex-direction: column;
              animation: homeFilmRoll 42s linear infinite;

              .filmGroup {
                display: flex;
                flex-direction: column;
                flex: none;
                gap: 9px;
                padding-bottom: 9px;

                .filmFrame {
                  width: 100%;
                  flex: none;
                  aspect-ratio: 16 / 9;
                  border-radius: var(--ui-radius);
                  background: #292d2d url("@/assets/setupFilmAtlas.jpg") no-repeat;
                  background-size: 300% 300%;
                  box-shadow: 0 3px 8px #0005;
                }
              }
            }
            &:nth-child(even) .filmTrack { animation-direction: reverse; animation-duration: 48s; }
            &:nth-child(1) .filmTrack { animation-delay: -9s; }
            &:nth-child(2) .filmTrack { animation-delay: -22s; }
            &:nth-child(3) .filmTrack { animation-duration: 38s; animation-delay: -16s; }
            &:nth-child(4) .filmTrack { animation-delay: -31s; }
            &:nth-child(5) .filmTrack { animation-delay: -7s; }
          }
        }
      }
      &.motionPaused, &:focus-within {
        .filmTrack { animation-play-state: paused; }
      }
      @media (prefers-reduced-motion: reduce) {
        .filmTrack { animation-play-state: paused; }
      }

      .creationCard {
        position: relative;
        width: min(100%, 760px);
        min-width: 0;
        // ACT: 采用实色输入面板，防止滚动影像触发逐帧背景模糊计算。
        background: var(--el-bg-color-overlay);
        border: 1px solid color-mix(in srgb, var(--el-text-color-primary) 15%, var(--el-border-color-light));
        border-radius: var(--ui-radius-large);
        box-shadow: 0 14px 36px #0005;
        padding: 12px;

        .promptCard {
          position: relative; border-radius: var(--ui-radius); background: var(--el-bg-color);
          border-color: var(--el-border-color); transition: border-color .2s;
          &:focus-within, &.draggingAttachments { border-color: var(--el-color-primary); }
          :deep(.el-card__body) { padding: 12px 12px 5px; }
          :deep(.el-textarea__inner) { padding: 2px 0; box-shadow: none; background: transparent; font: inherit; font-size: 14px; line-height: 1.8; }
          :deep(.el-card__footer) { padding: 4px 8px 8px; border-top: 0; background: transparent; }
          .promptAttachments { margin-bottom: 10px; }
          .attachmentDropOverlay {
            position: absolute; inset: 0; z-index: 2; display: grid; place-content: center; text-align: center; justify-items: center; gap: 5px;
            background: var(--el-bg-color); color: var(--el-text-color-regular); pointer-events: none;
            span { font-size: 12px; color: var(--el-text-color-secondary); }
          }
          .composerFooter {
            display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 8px;
            .composerTools {
              display: flex; align-items: center; gap: 5px; min-width: 0; flex: 1;
              .attachmentButton { padding: 0; margin: 0; width: 30px; height: 30px; flex-shrink: 0; }
              :deep(.workspaceButton) { max-width: calc(100% - 35px); padding: 0 6px; height: 30px; margin: 0; }
            }
            .modelSelect { min-width: 0; max-width: 100%; margin-left: auto; :deep(.modelButton) { height: 30px; } }
          }
        }
        .workspaceHint { margin: 9px 0 2px; display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 1.5; color: var(--el-text-color-secondary); svg { flex: none; margin-top: 1px; } }
        .creationActions { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; gap: 8px; .el-button { margin: 0; } }
      }
    }
  }
  .previewSection {
    min-width: 0;
    .sectionHeader { display: flex; align-items: center; justify-content: space-between; min-height: 24px; margin-bottom: 12px; }
    .recentGrid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
      gap: 12px;

      .recentCard {
        display: block; min-width: 0; padding: 0; overflow: hidden; text-align: start; font: inherit; color: var(--el-text-color-primary);
        background: var(--el-bg-color-overlay); border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); cursor: pointer;
        transition: border-color .18s, background .18s;
        &:hover { border-color: var(--el-color-primary); background: var(--el-fill-color-light); }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
        &:disabled { opacity: .65; cursor: wait; }
        .projectCover { aspect-ratio: 2; background: var(--el-fill-color); }
        .recentDetails {
          display: flex; align-items: center; gap: 10px; padding: 12px;
          .recentInfo {
            flex: 1; min-width: 0; display: grid; gap: 5px;
            strong, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            strong { font-size: 14px; font-weight: 600; }
            small { color: var(--el-text-color-secondary); font-size: 12px; }
          }
          > svg { flex: none; color: var(--el-text-color-secondary); }
        }
        &:hover .recentDetails > svg { color: var(--vidora-accent-text); }
      }
    }
  }
  &.emptyHome {
    .homeSections { gap: 18px; }
    .creationPanel .creationStage { min-height: clamp(365px, 46vh, 440px); }
    .emptyRecent { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; color: var(--el-text-color-secondary); font-size: 13px; }
  }
  @media (max-width: 850px) {
    .creationPanel .creationStage {
      min-height: 340px;
      padding: 112px 14px 14px;
      .creationArtwork .filmWall {
        top: -18%;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        .filmReel:nth-child(n + 4) { display: none; }
      }
    }
  }
  @media (max-width: 560px) {
    .homeHeader { flex-wrap: wrap; }
    .creationPanel .creationStage {
      padding: 85px 7px 8px;
      .creationArtwork .filmWall {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        .filmReel:nth-child(n + 3) { display: none; }
      }
      .creationCard { padding: 8px; }
    }
  }
}
@keyframes homeFilmRoll {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(0, -50%, 0); }
}
</style>
