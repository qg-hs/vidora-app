<template>
  <section class="trumanMap" aria-labelledby="trumanMapTitle">
    <header class="intro">
      <h1 id="trumanMapTitle">白模预演<span class="titleLatin">TrumanMap</span></h1>
      <p class="introDescription">一句话搭出白模场景，排好人物走位和镜头路线，开拍前先把整场戏走一遍。</p>
    </header>
    <!-- ACT: 顶部是同一处白模片场的多机位镜头条，纯装饰；中间一格为当前镜头。 -->
    <div class="shotReel" aria-hidden="true">
      <div class="shotTrack">
        <div v-for="(shot, index) in shots" :key="shot.name" class="shotCard" :class="{ active: index === activeShot }">
          <stageScene :shot="shot" />
          <span class="shotLabel">{{ String(index + 1).padStart(2, "0") }}&nbsp;&nbsp;{{ shot.name }}</span>
          <span v-if="index === activeShot" class="shotRecording"><span class="recordingDot" />REC</span>
        </div>
      </div>
      <div class="timeline">
        <span class="timelineTicks" />
        <span class="playhead">00:00:12:08</span>
      </div>
    </div>

    <div class="composer">
      <el-input v-model="prompt" type="textarea" :autosize="{ minRows: 2, maxRows: 8 }" resize="none" placeholder="写下场景布局、人物走位和镜头运动，生成可以反复调整的白模预演" aria-label="预演描述" />
      <div class="composerBar">
        <div class="composerTools">
          <workspacePicker ref="folderPicker" v-model="sceneDirectory" :disabled="busy" />
          <modelPopover v-model="selectedModel" v-model:reasoningEffort="reasoningEffort" class="modelPill" />
          <el-select v-model="aspectRatio" class="toolPill" aria-label="画面比例">
            <template #prefix><icon-aspect-ratio :size="15" aria-hidden="true" /></template>
            <el-option v-for="ratio in aspectRatios" :key="ratio" :label="ratio" :value="ratio" />
          </el-select>
          <el-select v-model="duration" class="toolPill" aria-label="预演时长">
            <template #prefix><icon-clock-hour-4 :size="15" aria-hidden="true" /></template>
            <el-option v-for="option in durationOptions" :key="option.value" :label="translate(option.label)" :value="option.value" />
          </el-select>
        </div>
        <button v-if="!sceneDirectory" class="generateButton" type="button" :disabled="busy" @click="folderPicker?.chooseDirectory()">
          <icon-folder :size="14" aria-hidden="true" />
          <span>选择文件夹</span>
        </button>
        <button v-else class="generateButton" type="button" :disabled="busy || !prompt.trim()" :aria-busy="generating" @click="generate">
          <icon-player-play-filled :size="14" aria-hidden="true" />
          <span>生成预演</span>
        </button>
      </div>
    </div>
    <p v-if="!sceneDirectory" class="folderHint" role="status">请先选择一个空文件夹，白模场景和导出的素材会保存在这里。</p>

    <div class="suggestions" role="group" aria-label="示例描述">
      <button v-for="option in suggestionOptions" :key="option.label" class="suggestion" type="button" @click="prompt = translate(option.label)">
        <span>{{ translate(option.label) }}</span>
        <icon-arrow-up-right :size="14" aria-hidden="true" />
      </button>
    </div>

    <section class="sceneList" aria-labelledby="trumanMapScenesTitle">
      <header class="sceneListHeader">
        <h2 id="trumanMapScenesTitle">我的白模场景</h2>
        <button v-if="workspaceStore.sceneList.length" v-loading="creating" class="sceneAction" type="button" :disabled="!!projectDirectory || picker?.selecting" :aria-busy="creating" @click="createScene"><icon-plus :size="16" aria-hidden="true" />新建场景</button>
      </header>
      <div class="sceneGrid">
        <button v-if="!workspaceStore.sceneList.length" v-loading="creating" class="sceneCreate" type="button" :disabled="!!projectDirectory || picker?.selecting" :aria-busy="creating" @click="createScene">
          <icon-plus :size="22" aria-hidden="true" />新建场景
        </button>
        <div v-if="!workspaceStore.sceneList.length" class="sceneEmpty"><strong>暂无白模场景</strong><span>新建场景，或通过上方描述生成预演。</span></div>
        <projectCard v-for="scene in workspaceStore.sceneList" :key="scene.directory" :project="scene" :actionLabel="translate('打开场景')" :disabled="!!projectDirectory || picker?.selecting" @select="projectDirectory = scene.directory">
          <template #actions>
            <el-dropdown-item :icon="IconEdit" @click="renameScene(scene)">重命名</el-dropdown-item>
            <el-dropdown-item class="removeAction" :icon="IconTrash" divided title="从列表移除，不删除文件" @click="workspaceStore.removeScene(scene.directory)">移除场景</el-dropdown-item>
          </template>
        </projectCard>
      </div>
    </section>
    <workspacePicker ref="picker" hideTrigger />
    <sceneProject v-if="projectDirectory" :directory="projectDirectory" :request="sceneRequest" @close="projectDirectory = ''; sceneRequest = undefined; creating = false" />
  </section>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import axios from "axios";
import { computed, defineAsyncComponent, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { IconEdit, IconTrash } from "@tabler/icons-vue";
import modelPopover from "@/components/modelPopover.vue";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import workspacePicker from "../../workspacePicker.vue";
import projectCard from "../projects/projectCard.vue";
import stageScene from "./stageScene.vue";

// 承载 TrumanMap 时要加载 three 等节点运行时，打开场景时才载入。
const sceneProject = defineAsyncComponent(() => import("./sceneProject.vue"));
const workspaceStore = useWorkspaceStore();
const picker = ref<InstanceType<typeof workspacePicker>>();
// 正在打开的场景文件夹；有值时承载 TrumanMap 场景编辑器，退出后清空。打开成功的场景记入“我的白模场景”。
const projectDirectory = ref("");
// 只有从“新建场景”进入时在该卡片上转圈，点已有场景卡片打开时不转。
const creating = ref(false);

async function createScene() {
  const directory = await picker.value?.chooseDirectory();
  if (!directory) return;
  creating.value = true;
  projectDirectory.value = directory;
}

// 只改列表里显示的名称，不改文件夹名。
async function renameScene(scene: Project) {
  const result = await ElMessageBox.prompt("请输入名称", "重命名场景", {
    inputValue: scene.name, confirmButtonText: "保存", cancelButtonText: "取消",
    inputValidator: value => !!value?.trim() || "场景名称不能为空",
  }).catch(() => null);
  if (result) workspaceStore.renameScene(scene.directory, result.value);
}

const prompt = ref("");
const selectedModel = ref("");
const reasoningEffort = ref("");
const folderPicker = ref<InstanceType<typeof workspacePicker>>();
// 首页输入框选的场景文件夹；“生成预演”在这里新建场景并把描述发给内置 Agent。
const sceneDirectory = ref("");
const sceneRequest = ref<{ prompt: string; model: string; reasoningEffort: string; format: string }>();
const generating = ref(false);
const busy = computed(() => generating.value || !!projectDirectory.value || !!picker.value?.selecting || !!folderPicker.value?.selecting);

// 和首页新建项目一致：只用空文件夹新建，已有场景从“我的白模场景”打开。
async function generate() {
  if (busy.value || !prompt.value.trim()) return;
  generating.value = true;
  try {
    const { empty } = await useWorkspaceFiles(sceneDirectory.value).list();
    if (!empty) return void ElMessage.warning("该文件夹不为空，请重新选择空文件夹；已有场景请在“我的白模场景”里打开。");
    const seconds = durationOptions.find(option => option.value === duration.value && option.value !== "auto");
    sceneRequest.value = {
      prompt: seconds ? `${prompt.value.trim()}\n\n预演时长：约${seconds.value}秒。` : prompt.value.trim(),
      model: selectedModel.value, reasoningEffort: reasoningEffort.value, format: aspectRatio.value,
    };
    projectDirectory.value = sceneDirectory.value;
  } catch (error) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message || "无法读取文件夹，请重试" : error instanceof Error ? error.message : "无法读取文件夹，请重试");
  } finally {
    generating.value = false;
  }
}
// 与 TrumanMap 成片画幅一致。
const aspectRatios = ["16:9", "9:16", "2.39:1", "1.85:1", "4:3"];
const aspectRatio = ref(aspectRatios[0]!);
const durationOptions = [
  { value: "auto", label: "自动时长" },
  { value: "5", label: "5 秒" },
  { value: "10", label: "10 秒" },
  { value: "15", label: "15 秒" },
];
const duration = ref("auto");
const suggestionOptions = [
  { label: "雨夜巷口两人对峙，镜头从背后缓慢推近" },
  { label: "地铁站台追逐戏，手持跟拍穿过人群" },
  { label: "黄昏屋顶告别，镜头环绕一圈后拉到全景" },
];
// 同一处片场的不同机位：target 为对准点，distance 为距离，elevation 为俯仰角，azimuth 为水平方位（0 在南、90 在东），focal 越大视角越窄。
const shots: { name: string; target: [number, number, number]; distance: number; elevation: number; azimuth: number; focal: number; rig?: boolean }[] = [
  { name: "TOP", target: [640, 820, 0], distance: 640, elevation: 84, azimuth: 0, focal: 1.4, rig: true },
  { name: "MEDIUM", target: [650, 818, 10], distance: 200, elevation: 12, azimuth: 30, focal: 1.5 },
  { name: "CLOSE", target: [636, 812, 15], distance: 56, elevation: 6, azimuth: -35, focal: 1.7 },
  { name: "WIDE", target: [620, 770, 40], distance: 1000, elevation: 28, azimuth: 30, focal: 1.5, rig: true },
  { name: "LOW", target: [700, 640, 110], distance: 330, elevation: -18, azimuth: 20, focal: 1.4 },
  { name: "TRACK", target: [650, 820, 10], distance: 260, elevation: 8, azimuth: 90, focal: 1.5 },
  { name: "OVER", target: [631, 813, 14], distance: 85, elevation: 8, azimuth: 60, focal: 1.5 },
];
const activeShot = 3;
</script>

<style lang="scss" scoped>
.trumanMap {
  container-type: inline-size;
  max-width: 1080px;
  margin: 0 auto;

  .intro {
    margin: 0 0 18px;

    h1 {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px 10px;
      margin: 0;
      font-size: 26px;
      font-weight: 650;
      line-height: 1.3;
      letter-spacing: -0.025em;

      .titleLatin { color: var(--el-text-color-secondary); font-size: 19px; font-weight: 400; }
    }

    .introDescription { margin: 7px 0 0; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.65; }
  }

  .shotReel {
    margin-bottom: 16px;

    .shotTrack {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, 1.7fr) repeat(3, minmax(0, 1fr));
      align-items: center;
      gap: 7px;
      padding: 3px 1px 7px;

      .shotCard {
        position: relative;
        aspect-ratio: 16 / 9;
        overflow: hidden;
        border: 1px solid var(--el-border-color);
        border-radius: 6px;
        background: linear-gradient(var(--el-fill-color-dark), var(--el-fill-color-light));
        opacity: 0.85;

        &.active {
          border-color: var(--vidora-accent-text, var(--el-color-primary));
          box-shadow: 0 0 0 2px color-mix(in srgb, var(--el-color-primary) 15%, transparent);
          opacity: 1;
        }

        .shotLabel {
          position: absolute;
          inset: auto 0 0;
          display: flex;
          align-items: end;
          height: 25px;
          padding: 0 6px 4px;
          color: #f5f7fa;
          background: linear-gradient(transparent, rgb(18 22 29 / 65%));
          font: 500 10px / 1.2 ui-monospace, monospace;
          white-space: nowrap;
        }

        .shotRecording {
          position: absolute;
          top: 6px;
          left: 6px;
          display: flex;
          align-items: center;
          gap: 4px;
          padding: 2px 4px;
          border-radius: 3px;
          color: #f5f7fa;
          background: rgb(18 22 29 / 56%);
          font: 500 10px / 1.2 ui-monospace, monospace;

          .recordingDot {
            width: 5px;
            height: 5px;
            border-radius: 50%;
            background: var(--el-color-danger);
            animation: recordingBlink 1.2s steps(2, jump-none) infinite;
            @media (prefers-reduced-motion: reduce) { animation: none; }
          }
        }
      }
    }

    .timeline {
      position: relative;
      height: 21px;
      margin: 0 4px;

      .timelineTicks {
        display: block;
        height: 8px;
        background:
          repeating-linear-gradient(90deg, var(--el-border-color) 0 1px, transparent 1px 42px) left top / 100% 8px no-repeat,
          repeating-linear-gradient(90deg, var(--el-border-color) 0 1px, transparent 1px 10.5px) left top / 100% 4px no-repeat;
        mask-image: linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent);
      }

      .playhead {
        position: absolute;
        top: 7px;
        left: 50%;
        padding: 3px 5px;
        transform: translateX(-50%);
        background: var(--el-bg-color);
        color: var(--vidora-accent-text, var(--el-color-primary));
        font: 500 10px / 1.1 ui-monospace, monospace;
        white-space: nowrap;

        &::before {
          position: absolute;
          top: -13px;
          left: 50%;
          width: 1px;
          height: 12px;
          background: var(--el-color-primary);
          content: "";
        }
      }
    }
  }

  .composer {
    padding: 10px 10px 8px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--ui-radius-large, 12px);
    background: var(--el-bg-color-overlay);
    transition: border-color 0.18s;

    &:focus-within { border-color: color-mix(in srgb, var(--el-color-primary) 45%, var(--el-border-color)); }

    :deep(.el-textarea__inner) {
      padding: 4px 4px 8px;
      box-shadow: none;
      background: transparent;
      font-size: 13px;
      line-height: 1.7;
    }

    .composerBar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 6px;

      .composerTools {
        display: flex;
        align-items: center;
        flex: 1;
        flex-wrap: wrap;
        gap: 4px;
        min-width: 0;

        :deep(.workspaceButton) { max-width: 180px; height: 30px; margin: 0; padding: 0 6px; }
        .modelPill { min-width: 0; max-width: 220px; :deep(.modelButton) { height: 30px; padding: 0 6px; } }

        .toolPill {
          width: 108px;
          :deep(.el-select__wrapper) {
            min-height: 30px;
            padding: 0 6px;
            background: transparent;
            box-shadow: none;
            &:hover { background: var(--el-fill-color-light); }
            .el-select__selected-item { font-size: 12px; }
          }
        }
      }

      .generateButton {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 32px;
        margin-inline-start: auto;
        padding: 0 12px;
        border: 0;
        border-radius: var(--ui-radius-small, 6px);
        background: var(--el-color-primary);
        color: var(--vidora-primary-ink, var(--el-color-white));
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        &:hover:not(:disabled) { background: var(--el-color-primary-light-3); }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
        &:disabled { cursor: not-allowed; opacity: 0.45; }
      }
    }
  }

  .folderHint { margin: 7px 1px 0; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.6; }

  .suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: 5px 8px;
    margin-top: 12px;

    .suggestion {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      padding: 4px 7px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: var(--ui-radius-small, 6px);
      background: transparent;
      color: var(--el-text-color-secondary);
      font: inherit;
      font-size: 11px;
      text-align: start;
      cursor: pointer;
      span { overflow-wrap: anywhere; }
      svg { flex-shrink: 0; }
      &:hover { background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
    }
  }

  .sceneList {
    margin: 28px 0 36px;

    .sceneListHeader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin: 0 0 12px;

      h2 { margin: 0; font-size: 17px; font-weight: 600; }

      .sceneAction {
        display: flex;
        align-items: center;
        gap: 5px;
        min-height: 31px;
        padding: 4px 10px;
        border: 1px solid var(--el-border-color-lighter);
        border-radius: var(--ui-radius-small, 6px);
        background: var(--el-bg-color-overlay);
        color: var(--el-text-color-primary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        svg { color: var(--vidora-accent-text, var(--el-color-primary)); }
        &:hover { background: var(--el-fill-color-light); }
        &:disabled { cursor: wait; opacity: 0.5; }
      }
    }

    .sceneGrid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;

      .sceneCreate {
        display: grid;
        place-content: center;
        justify-items: center;
        gap: 7px;
        aspect-ratio: 3 / 2;
        border: 1px dashed var(--el-border-color);
        border-radius: var(--ui-radius-large, 10px);
        background: var(--el-fill-color-light);
        color: var(--el-text-color-regular);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        svg { color: var(--vidora-accent-text, var(--el-color-primary)); }
        &:hover { border-color: var(--vidora-accent-text, var(--el-color-primary)); }
        &:disabled { cursor: wait; opacity: 0.5; }
      }

      .sceneEmpty {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 4px;
        grid-column: span 2;
        padding: 8px;
        color: var(--el-text-color-secondary);
        font-size: 11px;
        strong { color: var(--el-text-color-regular); font-size: 13px; font-weight: 550; }
      }
    }
  }

  @container (max-width: 720px) {
    .shotReel .shotTrack {
      grid-template-columns: repeat(2, minmax(0, 1fr)) minmax(0, 1.55fr) repeat(2, minmax(0, 1fr));
      .shotCard:first-child, .shotCard:last-child { display: none; }
    }
    .sceneList .sceneGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); .sceneEmpty { grid-column: auto; } }
  }

  @container (max-width: 440px) {
    .shotReel .shotTrack {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr) minmax(0, 1fr);
      .shotCard:nth-child(2), .shotCard:nth-child(6) { display: none; }
    }
    .sceneList .sceneGrid { grid-template-columns: minmax(0, 1fr); }
    .composer .composerBar .composerTools { flex-basis: 100%; }
  }
}

@keyframes recordingBlink { 50% { opacity: 0.2; } }
</style>
