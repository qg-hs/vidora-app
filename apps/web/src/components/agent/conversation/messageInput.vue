<template>
  <div class="messageInput" :class="{ draggingAttachments, voiceActive }" @dragenter.capture="dragEnterAttachments" @dragover.capture="dragOverAttachments" @dragleave.capture="dragLeaveAttachments" @drop.capture="dropAttachments">
    <div v-if="draggingAttachments" class="attachmentDropHint" role="status">
      <icon-paperclip :size="20" aria-hidden="true" />
      <span>松开添加附件</span>
      <small>图片、视频、文档或代码文件</small>
    </div>
    <div v-if="editingId" class="editingBanner"><span>编辑消息</span><el-button text size="small" :disabled="running || submitting || voiceActive" @click="cancelEdit">取消</el-button></div>
    <div
      class="senderResizeHandle"
      role="separator"
      aria-orientation="horizontal"
      aria-label="调整输入框高度"
      aria-valuemin="44"
      :aria-valuemax="senderMaxHeight"
      :aria-valuenow="senderHeight"
      tabindex="0"
      title="拖动调整输入框高度"
      @focus="senderHeight = sender?.chatElement.rollBox.clientHeight ?? 44"
      @pointerdown="startSenderResize"
      @pointermove="moveSenderResize"
      @pointerup="stopSenderResize"
      @pointercancel="stopSenderResize"
      @lostpointercapture="stopSenderResize"
      @keydown.up.prevent="setSenderHeight((sender?.chatElement.rollBox.clientHeight ?? 44) + 16)"
      @keydown.down.prevent="setSenderHeight((sender?.chatElement.rollBox.clientHeight ?? 44) - 16)" />
    <attachmentList v-if="draftAttachments.length" class="draftAttachments" :attachments="draftAttachments" :directory="directory" removable restorable :disabled="locked" @remove="draftAttachments.splice($event, 1)" @restore="restoreTextAttachment" />
    <div v-if="selectedSkill" class="selectedSkill">
      <span role="status" :title="selectedSkillTitle">{{ selectedSkillTitle }}</span>
      <el-button text circle :disabled="locked" aria-label="取消选中技能" title="取消选中技能" @click="clearSelectedSkill"><icon-x :size="14" /></el-button>
    </div>
    <div class="senderInput" @pointerdown.capture="armVoiceInput" @contextmenu="voiceActive && $event.preventDefault()" @dragstart="voiceActive && $event.preventDefault()">
      <div ref="senderElement" class="senderEditor" @keydown.capture="handleSenderKeydown"></div>
      <div v-if="voiceActive" class="voiceOverlay" role="status" aria-live="polite">
        <div class="voiceFeedback">
          <span class="voiceWave" aria-hidden="true"><span v-for="(level, index) in voiceBars" :key="index" :style="{ height: `${3 + level * 21}px` }" /></span>
          <span>{{ voiceState === 'starting' ? translate('正在启动语音识别…') : voiceState === 'listening' ? translate('正在听，松开或点停止即可转写') : translate('正在转写语音…') }}</span>
        </div>
        <div v-if="voiceText" class="voiceTranscript">{{ voiceText }}</div>
      </div>
    </div>
    <teleport v-for="target in draftMentionTargets" :key="target.key" :to="target.element"><mentionThumbnail v-bind="mentionThumbnailProps(target.mention)" :directory="directory"><icon-photo :size="14" /></mentionThumbnail></teleport>
    <mentionContent ref="draftMentionPreview" :mentions="draftMentions" :directory="directory" removable @remove="removeDraftMention" />
    <div class="senderActions">
      <modelPopover v-model="selectedModel" v-model:reasoningEffort="reasoningEffort" :active="active" :disabled="disabled || running || submitting || voiceActive" />
      <input ref="attachmentInput" type="file" :accept="attachmentAccept" multiple hidden :disabled="locked || running" @change="selectAttachments" />
      <el-button text circle :disabled="locked || running" aria-label="添加附件" :title="running ? '生成期间仅支持发送文字' : '添加附件'" @click="attachmentInput?.click()"><icon-paperclip :size="16" /></el-button>
      <mentionMenu ref="mentionMenuRef" :directory="directory" :active="active" :disabled="locked || running || !directory" :query="mentionQuery" :editor="senderElement" :currentCanvasId="createCanvasContext?.()?.id" @open="captureMentionPosition" @select="insertMentions" @dismiss="mentionQuery = undefined" />
      <skillMenu ref="skillMenuRef" :directory="directory" :active="active" :disabled="locked || running || !directory" :query="skillQuery" :editor="senderElement" @select="selectSkill" @dismiss="skillQuery = undefined" />
      <el-button class="voiceButton" :class="{ voiceActive }" text circle :disabled="!voiceSupported || voiceState === 'stopping' || (!voiceActive && locked)" :aria-label="voiceButtonLabel" :aria-pressed="voiceActive" :title="voiceButtonLabel" @click="voiceActive ? stopVoiceInput() : startVoiceInput()"><icon-microphone :size="18" /></el-button>
      <contextUsagePopover v-model:visible="contextMenuVisible" :usage="contextUsage" :stats="stats" :contextWindow="contextWindow" :disabled="voiceActive" />
      <el-button v-if="running" class="stopButton" text circle :disabled="stopping" aria-label="停止生成" title="停止生成" @click="emit('stop')"><icon-player-stop-filled :size="14" /></el-button>
      <el-button class="sendButton" type="primary" circle :disabled="voiceActive ? voiceState === 'stopping' : locked || (running && !!editingId) || (!running && !modelAvailable)" :aria-label="voiceActive ? voiceButtonLabel : sendLabel" :title="voiceActive ? voiceButtonLabel : sendTitle" @click="voiceActive ? stopVoiceInput() : submitDraft()">
        <icon-player-stop-filled v-if="voiceActive" :size="14" />
        <icon-arrow-up v-else :size="16" />
      </el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@vidora/i18n/vue";
import { computed, inject, ref, shallowRef, watch } from "vue";
import { IconArrowUp, IconMicrophone, IconPaperclip, IconPhoto, IconPlayerStopFilled, IconX } from "@tabler/icons-vue";
import { ElMessage } from "element-plus";
import { getReadableFileMimeType, readableFileAccept } from "@vidora/server/documentFormats";
import type { AgentContext, AgentMention, AgentStats } from "@vidora/server/agent/types";
import type { CanvasContext } from "@vidora/tool-canvas/runtime";
import modelPopover from "@/components/modelPopover.vue";
import skillMenu from "../skillMenu.vue";
import mentionMenu from "../mentionMenu.vue";
import mentionContent from "../mentionContent.vue";
import mentionThumbnail from "../mentionThumbnail.vue";
import { mentionName, mentionParts, mentionThumbnailProps } from "../mentionText";
import attachmentList from "../attachmentList.vue";
import { createPastedTextFile, readTextAttachment } from "../textAttachments";
import type { AgentAttachment, AgentMessage, AgentSkill } from "../types";
import contextUsagePopover from "./contextUsage.vue";
import useVoiceInput from "./useVoiceInput";
import xSender, { type AnyTagProps } from "x-sender";
import "x-sender/lib/XSender.css";

const props = defineProps<{ active: boolean; modelAvailable: boolean; disabled: boolean; busy: boolean; remoteRunning: boolean; stopping: boolean; submitting: boolean; deletingId?: string; directory?: string; contextUsage?: AgentContext; stats?: AgentStats; contextWindow: number }>();
const emit = defineEmits<{ submit: [mode?: "steer" | "followUp"]; stop: [] }>();
const selectedModel = defineModel<string>("selectedModel", { required: true });
const reasoningEffort = defineModel<string>("reasoningEffort", { required: true });
const editingId = defineModel<string>("editingId");
const recording = defineModel<boolean>("voiceActive", { default: false });
const restoringAttachment = defineModel<boolean>("restoringAttachment", { default: false });
const createCanvasContext = inject<(() => CanvasContext | undefined) | undefined>("canvas", undefined);
const draftAttachments = ref<AgentAttachment[]>([]);
const attachmentInput = ref<HTMLInputElement>();
const draggingAttachments = ref(false);
let attachmentDragDepth = 0;
const attachmentAccept = `image/*,video/*,${readableFileAccept}`;
const draftMentions = ref<AgentMention[]>([]);
const draftMentionTargets = shallowRef<{ key: symbol; element: HTMLElement; mention: AgentMention }[]>([]);
const draftMentionPreview = ref<InstanceType<typeof mentionContent>>();
type SelectedSkill = { name: string; displayName?: string; autoPrompt?: string };
const selectedSkill = shallowRef<SelectedSkill>();
const skillCommand = /^\s*\/skill:([a-z0-9][a-z0-9-]{0,63})(?:\s+|$)/i;
let editDraft: { model: AnyTagProps[][]; mentions: AgentMention[]; attachments: AgentAttachment[]; skill?: SelectedSkill } | undefined;
let sender: xSender | undefined;
const senderElement = ref<HTMLElement>();
const skillMenuRef = ref<InstanceType<typeof skillMenu>>();
const selectedSkillTitle = computed(() => {
  const skill = selectedSkill.value;
  return skill?.displayName ?? (skill && (skillMenuRef.value?.getDisplayName(skill.name) ?? skill.name));
});
const skillQuery = ref<string>();
const mentionMenuRef = ref<InstanceType<typeof mentionMenu>>();
const mentionQuery = ref<string>();
type MentionPosition = { node: ReturnType<xSender["getCurrentNode"]>; token?: string };
type MentionCommit = { trigger: string; trailingSpace: boolean };
let mentionPosition: MentionPosition | undefined;
let insertingMentions = false;
const senderHeight = ref(44);
const senderMaxHeight = ref(Math.max(44, window.innerHeight / 2));
let senderResize: { pointerId: number; y: number; height: number } | undefined;
const contextMenuVisible = ref(false);
const running = computed(() => props.busy || props.remoteRunning);
const locked = computed(() => props.disabled || props.submitting || props.stopping || props.deletingId !== undefined || restoringAttachment.value || voiceActive.value);
const sendLabel = computed(() => running.value ? "排队发送" : editingId.value ? "重发消息" : "发送消息");
const sendTitle = computed(() => running.value ? "排队发送，本轮完成后处理（Enter）；Ctrl/Cmd + Enter 引导当前任务" : `${sendLabel.value}（Enter）`);
const placeholder = computed(() => running.value ? translate("输入文字，Enter 排队，Ctrl/Cmd + Enter 引导…") : voiceSupported ? translate("输入消息，长按语音输入，@ 提及节点输出或全局素材…") : translate("输入消息，@ 提及节点输出或全局素材…"));
const { voiceSupported, voiceState, voiceText, voiceActive, voiceButtonLabel, voiceLevel, armVoiceInput, startVoiceInput, stopVoiceInput, clearVoicePress, cancelVoiceInput } = useVoiceInput({
  getSender: () => sender,
  active: () => props.active,
  disabled: () => props.disabled,
  locked: () => locked.value,
  onStart() {
    mentionQuery.value = undefined;
    skillQuery.value = undefined;
    contextMenuVisible.value = false;
  },
});
const voiceBars = computed(() => [0.35, 0.65, 0.85, 1, 0.85, 0.65, 0.35].map(weight => voiceLevel.value * weight));
watch(voiceActive, value => { recording.value = value; }, { flush: "sync" });
watch([locale, placeholder], () => {
  if (!sender) return;
  sender.updateConfig({ placeholder: placeholder.value });
  sender.chatElement.richText.setAttribute("aria-label", translate("消息"));
  for (const line of sender.chatEditor.NODES) for (const tag of line.children) {
    if (tag.type === "Mention") tag.$el.setAttribute("aria-label", t`预览 ${tag.name}`);
  }
});
watch([locked, () => props.active], ([locked, active]) => {
  if (!active || locked) resetAttachmentDrag();
  if (!active || locked) sender?.disable();
  else sender?.enable();
});
watch(() => props.active, active => {
  if (!active) contextMenuVisible.value = false;
}, { flush: "sync" });
watch(running, value => {
  if (!value) return;
  resetAttachmentDrag();
  mentionQuery.value = undefined;
  skillQuery.value = undefined;
  mentionPosition = undefined;
  mentionMenuRef.value?.closeMenu();
});

function submitDraft(mode: "steer" | "followUp" = "followUp") {
  if (locked.value || !props.active || (running.value && editingId.value)) return;
  if (!running.value && !props.modelAvailable) return ElMessage.warning("请先选择模型");
  if (selectedSkill.value) {
    const command = skillCommand.exec(getDraftContent());
    if (command && command[1] !== selectedSkill.value.name) {
      ElMessage.warning("正文中的技能指令与已选技能冲突，请保留一个");
      return;
    }
  }
  if (running.value && (draftAttachments.value.length || sender?.getTagData().mention.length)) {
    ElMessage.warning("生成期间仅支持发送文字，请先移除附件和提及；当前草稿已保留");
    return;
  }
  if (running.value) emit("submit", mode);
  else emit("submit");
}

function getDraftContent() {
  // XSender 的文本模型延后一帧更新；发送时读取 DOM，避免漏掉刚输入的字符。
  return sender?.getModel().map((line, lineIndex) => line.map((tag, tagIndex) => {
    if (tag.type === "Mention") return `{{mention:${tag.id}}}`;
    return sender?.chatEditor.NODES[lineIndex]?.children[tagIndex]?.$el.textContent ?? "";
  }).join("")).join("\n").replace(/[\ufeff\u200b]/g, "") ?? "";
}

function readMentionCaret(instance: xSender, range: Range): MentionPosition["node"] | undefined {
  const { endContainer, endOffset } = range;
  if (!instance.chatElement.richText.contains(endContainer)) return;
  const previous = endContainer.childNodes[endOffset - 1];
  const next = endContainer.childNodes[endOffset];
  const touchesCaret = (tag: MentionPosition["node"]["instance"]) => tag.$el.contains(endContainer) || tag.$el === previous || tag.$el === next;
  const current = instance.getCurrentNode()?.instance;
  let tag = current?.type === "Write" && touchesCaret(current) ? current : undefined;
  if (!tag) {
    for (const line of instance.chatEditor.NODES) {
      const found = line.children.find(item => item.type === "Write" && touchesCaret(item));
      if (found?.type === "Write") { tag = found; break; }
    }
  }
  if (!tag) return;
  const node = tag.$el.firstElementChild?.firstChild;
  if (!(node instanceof Text)) return;
  if (endContainer === node) return { node, offset: endOffset, instance: tag };
  if (endContainer === node.parentNode || endContainer === tag.$el) return { node, offset: endOffset ? node.length : 0, instance: tag };
  if (tag.$el === previous || tag.$el === next) return { node, offset: tag.$el === previous ? node.length : 0, instance: tag };
}

function captureMentionPosition() {
  // 键入 @ 时已记录命中的光标，不要在菜单打开后用编辑器的缓存位置覆盖它。
  if (mentionQuery.value === undefined) {
    const instance = sender;
    const selection = instance?.getSelection();
    const node = instance && selection?.rangeCount ? readMentionCaret(instance, selection.getRangeAt(0)) : undefined;
    mentionPosition = node ? { node } : undefined;
  }
  skillQuery.value = undefined;
}

function isMentionBoundary(caret: MentionPosition["node"], text: string, offset: number) {
  const before = text.slice(0, offset).replace(/[\ufeff\u200b]+$/, "");
  return before ? /\s$/.test(before) : caret.instance.context.children[0] === caret.instance;
}

function insertMentionTrigger(event: Event, trigger: string | null) {
  if ((trigger !== "@" && trigger !== "＠") || !event.cancelable || event.defaultPrevented) return false;
  const instance = sender;
  if (!instance || !props.active || locked.value || running.value || insertingMentions || instance.chatEditor.isComposition) return false;
  const selection = instance.getSelection();
  const caret = selection?.isCollapsed && selection.rangeCount ? readMentionCaret(instance, selection.getRangeAt(0)) : undefined;
  const text = caret?.node.textContent ?? "";
  // setText 会拆分编辑器的文本节点。模型仍落后一帧时保留原生输入，避免用旧文本覆盖草稿。
  if (!caret || caret.instance.text !== text.replace(/\ufeff/g, "") || !isMentionBoundary(caret, text, caret.offset)) return false;
  event.preventDefault();
  caret.instance.focus(caret.offset);
  void instance.setText(trigger).then(() => {
    if (sender === instance) updateMentionQuery();
  }).catch(error => {
    console.warn("无法插入引用触发符", error);
    ElMessage.error(translate("引用失败，请重试"));
  });
  return true;
}

function updateMentionQuery(commit?: MentionCommit) {
  const instance = sender;
  if (!instance || !props.active || locked.value || running.value || insertingMentions || instance.chatEditor.isComposition) return;
  const selection = instance.getSelection();
  if (!selection?.rangeCount || !instance.chatElement.richText.contains(selection.focusNode)) return;
  const selectsTrigger = !selection.isCollapsed && !!commit && selection.toString() === commit.trigger;
  const caret = selection.isCollapsed || selectsTrigger ? readMentionCaret(instance, selection.getRangeAt(0)) : undefined;
  const text = caret?.node.textContent ?? "";
  if (caret && commit && instance.chatElement.richText.contains(document.activeElement)) {
    // 不可取消的 IME 提交可能把光标留在触发符前，或保留同一次提交的尾随空格。只纠正这次输入，不扫描旧正文。
    let index = caret.offset;
    if (selectsTrigger) index--;
    else if (commit.trailingSpace && text.charAt(index) !== commit.trigger && /[ \u00a0\u3000]/.test(text.charAt(index - 1))) index -= 2;
    if (text.charAt(index) === commit.trigger && isMentionBoundary(caret, text, index)) {
      caret.offset = index + 1;
      caret.instance.focus(caret.offset);
    }
  }
  // 只跳过 XSender 的零宽占位符，用户输入的空格仍会结束搜索。
  const before = caret ? text.slice(0, caret.offset).replace(/[\ufeff\u200b]+$/, "") : "";
  const match = /[@＠]([^\s@＠]*)$/.exec(before);
  if (caret && match && isMentionBoundary(caret, before, match.index)) {
    mentionPosition = { node: { ...caret, offset: before.length }, token: match[0] };
    mentionQuery.value = match[1];
    skillQuery.value = undefined;
  } else if (mentionQuery.value !== undefined) {
    mentionPosition = undefined;
    mentionQuery.value = undefined;
  }
}

function handleSenderKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || sender?.chatEditor.isComposition) return;
  if (!event.ctrlKey && !event.metaKey && insertMentionTrigger(event, event.key)) return;
  const id = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-agent-mention]")?.dataset.agentMention : undefined;
  if (id && ["Enter", " "].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    draftMentionPreview.value?.preview(id);
    return;
  }
  if (mentionMenuRef.value?.handleKeydown(event)) return;
  skillMenuRef.value?.handleKeydown(event);
  if (event.defaultPrevented) return;
  if (running.value && event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    event.stopPropagation();
    submitDraft("steer");
  }
}

function captureMentionInsertion() {
  const instance = sender;
  const editor = instance?.chatElement.richText;
  const selection = instance?.getSelection();
  // 按选区末端插入，不替换用户已经选中的文字。
  const node = instance && props.active && editor?.contains(document.activeElement) && selection?.rangeCount
    ? readMentionCaret(instance, selection.getRangeAt(0)) : undefined;
  const composing = instance?.chatEditor.isComposition;
  const suffix = composing && node ? node.node.textContent?.slice(node.offset) : undefined;
  function assertAvailable() {
    if (running.value) throw new Error(translate("生成期间仅支持发送文字"));
    if (!instance || sender !== instance || !props.active || locked.value || insertingMentions) {
      throw new Error(translate("引用失败，请重试"));
    }
    return instance;
  }
  return async (mention: AgentMention) => {
    const current = assertAvailable();
    if (composing || current.chatEditor.isComposition) {
      const focused = document.activeElement;
      if (current.chatEditor.isComposition && focused instanceof HTMLElement && editor?.contains(focused)) focused.blur();
      await current.nextTick();
      assertAvailable();
      if (current.chatEditor.isComposition) {
        if (editor?.contains(document.activeElement)) throw new Error(translate("引用失败，请重试"));
        // ACT: XSender 1.4.6 的 blur 不清理组词标记；只有焦点已离开编辑器才清掉残留状态。
        current.chatEditor.isComposition = false;
      }
    }
    mentionMenuRef.value?.closeMenu();
    const text = node?.node.textContent ?? "";
    // 中文提交可能改变光标前的文字长度；只在光标后的原文仍匹配时沿用该位置。
    const caret = node && (suffix === undefined || text.endsWith(suffix))
      ? { ...node, offset: suffix === undefined ? node.offset : text.length - suffix.length } : undefined;
    await insertMentions([mention], caret ? { node: caret } : null);
  };
}

async function insertMentions(mentions: AgentMention[], position: MentionPosition | null = mentionPosition ?? null) {
  const instance = sender;
  if (!instance || locked.value || running.value || !props.active || insertingMentions) return;
  const currentIds = new Set(instance.getTagData().mention.map(item => item.id));
  if (currentIds.size + mentions.length > 20) return ElMessage.warning("每条消息最多提及 20 个输出或素材");
  insertingMentions = true;
  try {
    const caret = position?.node;
    const token = position?.token;
    const validCaret = caret && instance.chatElement.richText.contains(caret.instance.$el) && caret.instance.$el.contains(caret.node)
      && caret.offset <= (caret.node.textContent?.length ?? 0);
    if (token && (!validCaret || caret.node.textContent?.slice(caret.offset - token.length, caret.offset) !== token)) {
      throw new Error(translate("引用失败，请重试"));
    }
    if (validCaret) caret.instance.focus(caret.offset);
    else instance.focus("last");
    if (token) await instance.backspace(-token.length);
    for (const mention of mentions) {
      if (sender !== instance || locked.value || running.value || !props.active) break;
      draftMentions.value.push(mention);
      await instance.setMention({ id: mention.id, name: mentionName(mention) });
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "添加提及失败");
  } finally {
    mentionQuery.value = undefined;
    mentionPosition = undefined;
    insertingMentions = false;
  }
}

async function removeDraftMention(id: string) {
  if (!locked.value) await sender?.removeMention([id]);
}

async function selectSkill(skill: AgentSkill) {
  if (!props.active || locked.value || running.value) return;
  const instance = sender;
  const query = skillQuery.value;
  const previousPrompt = selectedSkill.value?.autoPrompt;
  const selection: SelectedSkill = { name: skill.name, displayName: skill.displayName };
  // 标签不依赖编辑器是否就绪；范文回填不能阻止选择。
  selectedSkill.value = selection;
  skillMenuRef.value?.closeMenu();
  mentionMenuRef.value?.closeMenu();
  if (!instance || instance.chatEditor.isComposition) return;

  try {
    const content = getDraftContent();
    const search = query !== undefined && content === `/${query}`;
    const command = skillCommand.exec(content);
    const body = search ? "" : content.slice(command?.[0].length ?? 0);
    const untouchedPrompt = content === previousPrompt;
    const canReplaceBody = (!body.trim() || untouchedPrompt) && !instance.getTagData().mention.length;
    const defaultPrompt = canReplaceBody && !editingId.value ? skill.defaultPrompt : undefined;
    let model: AnyTagProps[][] | undefined;

    if (canReplaceBody && (defaultPrompt || untouchedPrompt || search || command)) {
      model = (defaultPrompt ?? "").split("\n").map(text => [{ type: "Write", text }]);
    } else if (command) {
      // 重置旧命令时保留最新正文及原有 Mention；模型的文本值可能落后一帧。
      model = instance.getModel().map((line, lineIndex) => line.map((tag, tagIndex) => tag.type !== "Write" ? tag : {
        ...tag, text: instance.chatEditor.NODES[lineIndex]?.children[tagIndex]?.$el.textContent?.replace(/[\ufeff\u200b]/g, "") ?? tag.text,
      }));
      const lineIndex = model.findIndex(line => line.some(tag => tag.type !== "Write" || !!tag.text.trim()));
      const first = model[lineIndex]?.[0];
      if (first?.type !== "Write" || skillCommand.exec(first.text)?.[1] !== command[1]) {
        ElMessage.warning(translate("技能已选中，请先移除正文开头的技能指令再发送"));
        return;
      }
      first.text = first.text.replace(skillCommand, "");
      model = model.slice(lineIndex + (!first.text && model[lineIndex]?.length === 1 && model.length > lineIndex + 1 ? 1 : 0));
    }

    selection.autoPrompt = defaultPrompt;
    if (model) await instance.reset({ clearHistory: false, chatNode: model });
    else instance.focus("last");
  } catch (error) {
    selection.autoPrompt = undefined;
    console.warn("选择技能后无法更新输入框正文", error);
    if (selectedSkill.value === selection) ElMessage.warning(translate("技能已选中，正文未能自动更新"));
  }
}

function clearSelectedSkill() {
  selectedSkill.value = undefined;
  sender?.focus("last");
}

async function fillPrompt(prompt: string, attachments?: AgentAttachment[]) {
  const instance = sender;
  if (!instance || locked.value) return false;
  if (running.value && attachments?.length) {
    ElMessage.warning("生成期间仅支持发送文字，当前草稿已保留");
    return false;
  }
  draftMentions.value = [];
  selectedSkill.value = undefined;
  if (attachments) draftAttachments.value = [...attachments];
  await instance.reset({ clearHistory: false, chatNode: [[{ type: "Write", text: prompt }]] });
  if (sender !== instance) return false;
  instance.focus("last");
  return true;
}

async function editMessage(item: AgentMessage) {
  const instance = sender;
  if (!instance || locked.value || running.value || item.role !== "user") return;
  if (!editingId.value) editDraft = { model: instance.getModel(), mentions: [...draftMentions.value], attachments: [...draftAttachments.value], skill: selectedSkill.value };
  editingId.value = item.id;
  draftMentions.value = [...item.mentions ?? []];
  draftAttachments.value = [...item.attachments ?? []];
  mentionMenuRef.value?.closeMenu();
  const command = skillCommand.exec(item.content);
  selectedSkill.value = command?.[1] ? { name: command[1] } : undefined;
  const content = item.content.slice(command?.[0].length ?? 0);
  const model: AnyTagProps[][] = content.split("\n").map(line => mentionParts(line, item.mentions).map(part => part.mention
    ? { type: "Mention", id: part.mention.id, name: mentionName(part.mention) } : { type: "Write", text: part.text }));
  await instance.reset({ chatNode: model });
  if (sender === instance) instance.focus("last");
}

async function restoreEditingDraft() {
  const draft = editDraft;
  editDraft = undefined;
  editingId.value = undefined;
  selectedSkill.value = draft?.skill;
  draftMentions.value = draft?.mentions ?? [];
  draftAttachments.value = draft?.attachments ?? [];
  await sender?.reset({ chatNode: draft?.model });
}

async function cancelEdit() {
  if (running.value || props.submitting || props.deletingId !== undefined || voiceActive.value) return;
  clearVoicePress();
  await restoreEditingDraft();
}

function setSenderHeight(height: number) {
  if (!sender) return;
  senderMaxHeight.value = Math.max(44, window.innerHeight / 2);
  senderHeight.value = Math.max(44, Math.min(senderMaxHeight.value, Math.round(height)));
  sender.chatElement.rollBox.style.height = `${senderHeight.value}px`;
}

function startSenderResize(event: PointerEvent) {
  if (event.button !== 0 || senderResize || !sender || voiceActive.value) return;
  event.preventDefault();
  senderResize = { pointerId: event.pointerId, y: event.clientY, height: sender.chatElement.rollBox.getBoundingClientRect().height };
  senderHeight.value = senderResize.height;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function moveSenderResize(event: PointerEvent) {
  if (senderResize?.pointerId !== event.pointerId) return;
  setSenderHeight(senderResize.height + senderResize.y - event.clientY);
}

function stopSenderResize(event: PointerEvent) {
  if (senderResize?.pointerId === event.pointerId) senderResize = undefined;
}

async function restoreTextAttachment(index: number) {
  const instance = sender;
  const attachment = draftAttachments.value[index];
  if (!instance || locked.value || !props.active || attachment?.mimeType !== "text/plain") return;
  restoringAttachment.value = true;
  try {
    const text = await readTextAttachment(attachment, props.directory);
    if (sender !== instance || !props.active || props.disabled || !draftAttachments.value.includes(attachment)) return;
    instance.focus("last");
    await instance.setText(`${instance.isEmpty(false) ? "" : "\n"}${text}`);
    if (sender === instance) draftAttachments.value = draftAttachments.value.filter(item => item !== attachment);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "还原文本附件失败，请重试");
  } finally {
    restoringAttachment.value = false;
  }
}

function pasteAttachments(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files ?? []);
  if (!files.length && !running.value) {
    try {
      const file = createPastedTextFile(event.clipboardData?.getData("text/plain") ?? "");
      if (file) files.push(file);
    } catch (error) {
      event.preventDefault();
      event.stopImmediatePropagation();
      ElMessage.warning(error instanceof Error ? error.message : "无法添加文本附件");
      return;
    }
  }
  if (!files.length) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  addAttachments(files);
}

function selectAttachments(event: Event) {
  const input = event.target as HTMLInputElement;
  addAttachments(Array.from(input.files ?? []));
  input.value = "";
}

function resetAttachmentDrag() {
  attachmentDragDepth = 0;
  draggingAttachments.value = false;
}

function dragEnterAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  attachmentDragDepth++;
  dragOverAttachments(event);
}

function dragOverAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  draggingAttachments.value = !locked.value && !running.value && props.active;
  if (draggingAttachments.value) attachmentDragDepth = Math.max(1, attachmentDragDepth);
  event.dataTransfer.dropEffect = draggingAttachments.value ? "copy" : "none";
}

function dragLeaveAttachments(event: DragEvent) {
  if (!attachmentDragDepth) return;
  event.stopPropagation();
  if (--attachmentDragDepth === 0) resetAttachmentDrag();
}

function dropAttachments(event: DragEvent) {
  resetAttachmentDrag();
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (!files.length) return;
  event.preventDefault();
  event.stopPropagation();
  addAttachments(files);
}

function addAttachments(files: File[]) {
  if (locked.value) return;
  if (running.value) return ElMessage.warning("生成期间仅支持发送文字，请在本轮完成后添加附件");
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
    if (draftAttachments.value.length >= 20) {
      ElMessage.warning("每条消息最多添加 20 个附件");
      break;
    }
    draftAttachments.value.push({ name: file.name, path: "", mimeType, file });
  }
}

watch(senderElement, (element, _previous, onCleanup) => {
  if (!element) return;
  const instance = new xSender(element, {
    autoFocus: props.active,
    placeholder: placeholder.value,
    chatStyle: { minHeight: "44px", maxHeight: "50vh", fontSize: "14px", lineHeight: "24px" },
    keyboardSendFun: event => event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229 && !sender?.chatEditor.isComposition,
    keyboardWrapFun: event => event.key === "Enter" && event.shiftKey && !event.isComposing && event.keyCode !== 229 && !sender?.chatEditor.isComposition,
  });
  sender = instance;
  if (!props.active || locked.value) instance.disable();
  instance.bus.on("agentConversation", xSender.EventSet.EVENT_COMMON_SEND, () => submitDraft());
  instance.bus.on("agentConversation", xSender.EventSet.EVENT_COMMON_CHANGE, () => {
    skillQuery.value = /^\/([^\s/]*)$/.exec(instance.getText())?.[1];
    const targets: typeof draftMentionTargets.value = [];
    for (const line of instance.chatEditor.NODES) for (const tag of line.children) {
      if (tag.type !== "Mention") continue;
      tag.$el.dataset.agentMention = tag.id;
      tag.$el.setAttribute("role", "button");
      tag.$el.setAttribute("tabindex", "0");
      tag.$el.setAttribute("aria-label", t`预览 ${tag.name}`);
      const mention = draftMentions.value.find(item => item.id === tag.id);
      if (!mention || !mentionThumbnailProps(mention).thumbnail) continue;
      const content = tag.$el.querySelector<HTMLElement>(".chat-tag-mention");
      if (!content) continue;
      let element = content.querySelector<HTMLElement>(".agentMentionThumbnail");
      if (!element) {
        element = document.createElement("span");
        element.className = "agentMentionThumbnail";
        const label = document.createElement("span");
        label.className = "agentMentionLabel";
        label.textContent = content.textContent;
        content.replaceChildren(element, label);
      }
      targets.push({ key: draftMentionTargets.value.find(target => target.element === element)?.key ?? Symbol(), element, mention });
    }
    draftMentionTargets.value = targets;
    scheduleMentionQuery();
  });
  instance.bus.on("agentConversation", xSender.EventSet.EVENT_COMMON_TAG_CLICK, (tag: { type: string; id?: string }) => {
    if (tag.type === "Mention" && tag.id) draftMentionPreview.value?.preview(tag.id);
  });
  const editor = instance.chatElement.richText;
  const nextTick = instance.nextTick.bind(instance);
  instance.nextTick = callback => nextTick(() => { if (sender === instance && editor.isConnected) return typeof callback === "function" ? callback() : callback; });
  const chatEditor = instance.chatEditor as typeof instance.chatEditor & { insertNodes(nodes: AnyTagProps[][]): Promise<void> };
  const insertNodes = chatEditor.insertNodes.bind(chatEditor);
  chatEditor.insertNodes = async nodes => {
    // 异步粘贴和输入法回调在编辑器卸载后不再新建输入节点。
    if (sender === instance && editor.isConnected) await insertNodes(nodes);
  };
  editor.setAttribute("role", "textbox");
  editor.setAttribute("aria-label", translate("消息"));
  editor.setAttribute("aria-multiline", "true");
  element.addEventListener("paste", pasteAttachments, true);
  window.addEventListener("dragend", resetAttachmentDrag, true);
  window.addEventListener("drop", resetAttachmentDrag, true);
  window.addEventListener("blur", resetAttachmentDrag);
  let mentionUpdatePending = false;
  let nativeComposition = false;
  let mentionCommit: MentionCommit | undefined;
  function scheduleMentionQuery() {
    if (mentionUpdatePending) return;
    mentionUpdatePending = true;
    // 等本次输入及 IME 提交更新 DOM 后，再读光标；同一帧的多个事件只重新检测一次。
    void instance.nextTick(() => {
      mentionUpdatePending = false;
      if (nativeComposition) return;
      const commit = mentionCommit;
      mentionCommit = undefined;
      updateMentionQuery(commit);
    });
  }
  function startMentionComposition() {
    nativeComposition = true;
    mentionCommit = undefined;
  }
  function updateAfterMentionInput(event: InputEvent | CompositionEvent) {
    if (event instanceof InputEvent) {
      if (event.isComposing) return;
      if (nativeComposition && event.inputType !== "insertText" && event.inputType !== "insertFromComposition") return;
      const imeCommit = event.inputType === "insertCompositionText" || event.inputType === "insertFromComposition";
      const match = (imeCommit || mentionCommit?.trailingSpace ? /^([@＠])([ \u00a0\u3000]?)$/ : /^([@＠])$/).exec(event.data ?? "");
      if (match) {
        const trigger = match[1]!;
        mentionCommit = { trigger, trailingSpace: !!match[2] || (mentionCommit?.trigger === trigger && mentionCommit.trailingSpace) };
      } else if (event.data || !imeCommit) mentionCommit = undefined;
    } else {
      const match = /([@＠])([ \u00a0\u3000]?)$/.exec(event.data);
      mentionCommit = match ? { trigger: match[1]!, trailingSpace: !!match[2] } : undefined;
    }
    nativeComposition = false;
    // ACT: XSender 会将 229 当作组词键；原生事件已提交 @ 时，不让残留标记挡住光标校正。
    if (mentionCommit) instance.chatEditor.isComposition = false;
    scheduleMentionQuery();
  }
  const beforeMentionInput = (event: InputEvent) => {
    const trigger = event.data;
    if ((trigger !== "@" && trigger !== "＠") || nativeComposition || event.isComposing || event.inputType !== "insertText"
      || event.getTargetRanges?.().some(range => !range.collapsed)) return;
    instance.chatEditor.isComposition = false;
    insertMentionTrigger(event, trigger);
  };
  const updateCursor = (event: KeyboardEvent) => {
    if (event.key !== "Escape" && !nativeComposition && !event.isComposing && !mentionCommit) updateMentionQuery();
  };
  editor.addEventListener("keyup", updateCursor);
  editor.addEventListener("beforeinput", beforeMentionInput);
  editor.addEventListener("input", updateAfterMentionInput);
  editor.addEventListener("compositionstart", startMentionComposition);
  editor.addEventListener("compositionend", updateAfterMentionInput);
  onCleanup(() => {
    cancelVoiceInput();
    draftMentionTargets.value = [];
    sender = undefined;
    senderResize = undefined;
    element.removeEventListener("paste", pasteAttachments, true);
    window.removeEventListener("dragend", resetAttachmentDrag, true);
    window.removeEventListener("drop", resetAttachmentDrag, true);
    window.removeEventListener("blur", resetAttachmentDrag);
    resetAttachmentDrag();
    editor.removeEventListener("keyup", updateCursor);
    editor.removeEventListener("beforeinput", beforeMentionInput);
    editor.removeEventListener("input", updateAfterMentionInput);
    editor.removeEventListener("compositionstart", startMentionComposition);
    editor.removeEventListener("compositionend", updateAfterMentionInput);
    // ACT: XSender 1.4.6 的排队聚焦不会随 destroy 取消；保留回调所需字段，库修复后可恢复直接销毁。
    Object.assign(instance.chatEditor, { focusFirst: () => {}, focusLast: () => {}, focusMark: () => {}, cursorView: () => {} });
    for (const line of instance.chatEditor.NODES) for (const tag of line.children) {
      if (tag.type === "Write" || tag.type === "Input") tag.focus = () => {};
    }
    instance.bus.offKeyEvent("agentConversation");
    instance.bus.emit(xSender.EventSet.EVENT_COMMON_DESTROY);
  });
});


function getDraft() {
  const content = getDraftContent();
  const skill = selectedSkill.value;
  const body = skill ? content.replace(skillCommand, "") : content;
  // Pi 的会话队列按 ASCII 空格拆 Skill ID；正文内部可以保留多行。
  const prompt = skill ? `/skill:${skill.name}${body ? ` ${body}` : ""}` : body;
  return { prompt, attachments: draftAttachments.value, mentions: draftMentions.value, mentionedIds: sender?.getTagData().mention.map(mention => mention.id) ?? [] };
}

async function clearDraft() {
  draftAttachments.value = [];
  draftMentions.value = [];
  selectedSkill.value = undefined;
  await sender?.reset();
}

defineExpose({ getDraft, clearDraft, fillPrompt, editMessage, cancelEdit, restoreEditingDraft, captureMentionInsertion });
</script>

<style lang="scss">
.agentConversation {
  .messageInput {
    --chat-text: var(--el-text-color-primary);
    --chat-text-placeholder: var(--el-text-color-placeholder);
    --chat-rect-padding: 10px;
    --chat-mention-text: var(--el-color-primary);
    position: relative;
    flex-shrink: 0;
    margin: 0 9px 6px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--ui-radius-large);
    background: var(--el-bg-color);
    box-shadow: none;

    &:focus-within {
      border-color: var(--el-color-primary-light-5);
    }

    &.draggingAttachments {
      border-color: var(--el-color-primary-light-5);
    }

    &.voiceActive {
      border-color: var(--el-color-primary);
      box-shadow: 0 0 0 2px var(--el-color-primary-light-9);

      .senderInput {
        min-height: 100px;
        touch-action: none;
        user-select: none;
      }
    }

    .senderInput {
      position: relative;

      .voiceOverlay {
        position: absolute;
        inset: 0;
        z-index: 12;
        overflow: auto;
        padding: 12px;
        border-radius: var(--ui-radius-large);
        background: var(--el-bg-color);
        color: var(--el-text-color-placeholder);
        font-size: 14px;
        line-height: 24px;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        pointer-events: none;

        .voiceFeedback {
          display: flex;
          align-items: center;
          gap: 10px;
          min-height: 24px;
          color: var(--vidora-accent-text, var(--el-color-primary));

          .voiceWave {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            height: 24px;
            flex-shrink: 0;

            > span {
              width: 3px;
              min-height: 3px;
              border-radius: 3px;
              background: currentColor;
              transition: height 60ms linear;
            }
          }
        }

        .voiceTranscript { color: var(--el-text-color-primary); }

        @media (prefers-reduced-motion: reduce) {
          .voiceFeedback .voiceWave > span { transition: none; }
        }
      }
    }

    .attachmentDropHint {
      position: absolute;
      inset: 0;
      z-index: 13;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      border-radius: inherit;
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font-size: 14px;
      font-weight: 500;
      pointer-events: none;

      > svg {
        color: var(--el-text-color-secondary);
      }

      small {
        color: var(--el-text-color-secondary);
        font-size: 12px;
        font-weight: 400;
      }
    }

    .senderResizeHandle {
      position: absolute;
      z-index: 12;
      top: -4px;
      right: 12px;
      left: 12px;
      height: 8px;
      border-radius: 4px;
      cursor: ns-resize;
      touch-action: none;
      user-select: none;

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
      }
    }

    .draftAttachments {
      padding: 8px 9px 0;
    }

    .selectedSkill {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 9px 0;
      color: var(--vidora-accent-text, var(--el-color-primary));
      font-size: 12px;
      font-weight: 550;

      > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      > .el-button {
        flex-shrink: 0;
        width: 24px;
        height: 24px;
        margin: 0;
        padding: 0;
        color: inherit;
      }
    }

    .senderEditor .chat-placeholder-wrap {
      font-size: 14px;
      font-style: normal;
      line-height: 24px;
    }

    .editingBanner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 3px 12px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    .senderEditor .chat-tag-mention {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      vertical-align: middle;
      border-radius: var(--el-border-radius-small);
      background: var(--el-color-primary-light-9);
      color: var(--vidora-accent-text, var(--el-color-primary));
      white-space: normal;
      overflow-wrap: anywhere;
      cursor: pointer;

      .agentMentionThumbnail {
        display: inline-flex;
        flex-shrink: 0;

        .mentionThumbnail { width: 24px; height: 24px; border-radius: 3px; }
      }
      .agentMentionLabel { min-width: 0; }
    }

    .senderActions {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 2px;
      padding: 3px 6px 6px;
      flex-wrap: wrap;

      > .el-button {
        margin-left: 0;
      }

      .modelPopover {
        flex: 1;
        min-width: 84px;
        margin-right: auto;
      }

      .contextButton {
        width: 24px;
        height: 24px;
        flex-shrink: 0;
        margin: 0;
        padding: 0;

        &.is-text {
          background-color: transparent;
        }
      }

      .voiceButton {
        width: 28px;
        height: 28px;
        flex-shrink: 0;
        padding: 0;
        color: var(--el-text-color-secondary);

        &.voiceActive {
          background-color: var(--el-color-primary);
          color: var(--vidora-primary-ink, var(--el-color-white));
          box-shadow: 0 0 0 4px var(--el-color-primary-light-8);
        }
      }

      .stopButton {
        width: 28px;
        height: 28px;
        flex-shrink: 0;
        padding: 0;
        color: var(--el-text-color-regular);
      }

      .sendButton {
        width: 30px;
        height: 30px;
        flex-shrink: 0;
        margin: 0;
        border: none;
        border-radius: var(--ui-radius);
        color: var(--vidora-primary-ink, var(--el-color-white));
      }
    }
  }
}
</style>
