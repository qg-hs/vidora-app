<template>
  <div class="messageViewport">
    <ul v-if="pinnedBlocks.length" ref="pinnedList" class="pinnedBlocks" :aria-label="translate('已展开的执行详情')">
      <li v-for="block in pinnedBlocks" :key="block.key" class="pinnedBlock">
        <span class="pinnedNumber">#{{ block.number }}</span>
        <span class="pinnedTitle" :title="block.title">{{ block.title }}</span>
        <button class="pinnedClose" type="button" :data-pinned-block="block.key"
          :aria-label="translate('收起第 {number} 项：{title}', { number: block.number, title: block.title })" @click="closePinnedBlock(block.key)">
          <icon-chevron-up :size="14" aria-hidden="true" />{{ translate('收起') }}
        </button>
      </li>
    </ul>
    <div ref="messageList" class="messageList" role="region" aria-label="对话消息" tabindex="0">
      <chat-item v-if="!messages.length && !disabled" role="assistant" variant="text">
        <template #content>
          <section class="welcomeMessage" aria-label="开始新对话">
            <div class="welcomeHeader">
              <span class="welcomeIcon" aria-hidden="true">
                <svg class="welcomeLogo" viewBox="238 268 548 490" fill="none">
                  <path d="M300 330L512 696L724 330" stroke="currentColor" stroke-width="124" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </span>
              <div>
                <p class="welcomeLabel">你好，我是维景助手</p>
                <h3>从一个想法开始</h3>
              </div>
            </div>
            <p class="welcomeDescription">聊聊你的故事、画面或镜头，让我们一起把想法落到画布上。</p>
            <div class="welcomeSuggestions">
              <el-button v-for="item in welcomeSuggestions" :key="item.label" class="welcomeSuggestion" text bg :disabled="locked" :aria-label="`填入提示：${item.label}`" @click="emit('fillPrompt', item.prompt)">
                <component :is="item.icon" :size="19" aria-hidden="true" />
                <span class="suggestionContent"><strong>{{ item.label }}</strong><span>{{ item.description }}</span></span>
                <icon-arrow-up-right class="suggestionArrow" :size="15" aria-hidden="true" />
              </el-button>
            </div>
            <p class="welcomeHint">点击填入提示，也可以直接输入，或添加图片、视频和文档。</p>
          </section>
        </template>
      </chat-item>
      <div class="messageSpace" :style="{ height: `${messageVirtualizer.getTotalSize()}px` }">
        <div
          v-for="{ item, row, scopeId, activity, backgrounded, showBrowser } in visibleMessages"
          :key="item.id"
          :ref="measureMessage"
          :data-index="row.index"
          :data-message-id="item.id"
          :data-live-message="item.streaming || item.id === browserMessages.liveMessageId || undefined"
          class="messageRow"
          :style="{ transform: `translateY(${row.start}px)` }"
          :class="{ userMessage: item.role === 'user', editingMessage: editingId === item.id }">
          <chat-item :role="item.role" :variant="item.role === 'user' ? 'base' : 'text'" :textLoading="!!item.streaming && !compacting && !item.parts?.some(part => part.type === 'tool' || part.content)" animation="moving" @vue:updated="measureMessage($event.el?.parentElement ?? null)">
            <template #content>
              <div class="messageContent" :class="{ executionMessage: !!activity }">
                <div v-if="item.report" class="reportHeader"><icon-users-group :size="14" />{{ item.report.name }} 上报</div>
                <div v-if="item.agentMessage" class="reportHeader"><icon-users-group :size="14" />来自 {{ item.agentMessage.fromName }} 的消息</div>
                <template v-for="part in messageParts(item.parts, backgrounded)" :key="part.id">
                  <thinkingMessage v-if="part.type === 'thinking'" :part="part" :directory="directory"
                    :collapsed="blockCollapsed(scopeId, `thinking:${part.id}`)" @update:collapsed="setBlockCollapsed(scopeId, `thinking:${part.id}`, $event)" />
                  <chatReasoning v-else-if="part.type === 'activity'" class="messageReasoning" :collapsed="blockCollapsed(scopeId, part.id)" @update:collapsed="setBlockCollapsed(scopeId, part.id, $event)">
                    <template #expandIcon><component :is="blockCollapsed(scopeId, part.id) ? IconChevronRight : IconChevronDown" :size="14" aria-hidden="true" /></template>
                    <template #header>{{ translate('使用了 {count} 个工具', { count: part.tools.length }) }}</template>
                    <toolMessage v-for="entry in part.tools" :key="entry.id" :tool="entry.tool" :directory="directory" :collapsed="blockCollapsed(scopeId, `tool:${entry.tool.id}`)"
                      @update:collapsed="setBlockCollapsed(scopeId, `tool:${entry.tool.id}`, $event)" @copy="emit('copy', $event)" />
                  </chatReasoning>
                  <div v-else-if="part.type === 'tool' && part.tool.question" :data-question-call-id="part.tool.question.callId" tabindex="-1">
                    <toolMessage v-model:collapsed="part.collapsed" :tool="part.tool" :directory="directory" :hideDetails="backgrounded" @copy="emit('copy', $event)" />
                  </div>
                  <toolMessage v-else-if="part.type === 'tool' && !isBrowserTool(part.tool)" :tool="part.tool" :directory="directory" :collapsed="blockCollapsed(scopeId, `tool:${part.tool.id}`)"
                    @update:collapsed="setBlockCollapsed(scopeId, `tool:${part.tool.id}`, $event)" @copy="emit('copy', $event)" />
                  <messageMarkdown v-else-if="part.type === 'text' && part.content" :content="part.content" :streaming="!!item.streaming" :directory="directory" :openWorkspaceFile="openWorkspaceFile" />
                </template>
                <attachmentList v-if="item.attachments?.length" :attachments="item.attachments" :directory="directory" />
                <div v-if="item.role === 'user'" class="messageText"><mentionContent :content="item.content" :mentions="item.mentions" :directory="directory" /></div>
                <div v-if="item.error" class="messageError" role="alert">{{ item.error }}</div>
                <chatReasoning v-if="activity && (activity.parts.length || activity.streaming)" compact :data-background-turn="activity.turnId" :collapsed="blockCollapsed(scopeId, 'background')" @update:collapsed="setBlockCollapsed(scopeId, 'background', $event)">
                  <template #expandIcon><component :is="blockCollapsed(scopeId, 'background') ? IconChevronRight : IconChevronDown" :size="14" aria-hidden="true" /></template>
                  <template #header>
                    {{ activityTitle(activity) }}
                    <span v-if="activity.failed" class="activityFailure"> · {{ translate('{count} 个失败', { count: activity.failed }) }}</span>
                  </template>
                  <div v-for="part in activity.parts" :key="part.id" class="executionEntry">
                    <thinkingMessage v-if="part.type === 'thinking'" :part="part" :directory="directory" activityRow
                      :collapsed="blockCollapsed(scopeId, `thinking:${part.id}`)" @update:collapsed="setBlockCollapsed(scopeId, `thinking:${part.id}`, $event)" />
                    <toolMessage v-else :tool="part.tool" :directory="directory" activityRow :collapsed="blockCollapsed(scopeId, `tool:${part.tool.id}`)"
                      @update:collapsed="setBlockCollapsed(scopeId, `tool:${part.tool.id}`, $event)" @copy="emit('copy', $event)" />
                  </div>
                </chatReasoning>
              </div>
            </template>
          </chat-item>
          <div v-if="!item.streaming" class="messageActions">
            <template v-if="editingId === item.id">
              <el-button text size="small" :disabled="busy || deletingId !== undefined || voiceActive" @click="emit('cancelEdit')"><icon-x :size="14" />取消</el-button>
              <span class="editingHint">正在下方编辑</span>
            </template>
            <template v-else>
              <el-button v-if="item.content" class="messageAction" text circle aria-label="复制消息" title="复制消息" @click="emit('copy', mentionPlainText(item.content, item.mentions))"><icon-copy :size="14" /></el-button>
              <template v-if="item.role === 'user'">
                <el-button class="messageAction" text circle :disabled="locked || remoteRunning" aria-label="编辑消息" title="编辑消息" @click="emit('edit', item)"><icon-pencil :size="14" /></el-button>
              </template>
              <el-button v-if="!item.report && !item.agentMessage" class="messageAction" text circle :loading="branchingId === item.id" :disabled="locked || remoteRunning || !(item.entryId || item.replyTo)" aria-label="从此消息创建分支" title="从此消息创建分支" @click="emit('branch', item)"><icon-arrow-fork v-if="branchingId !== item.id" :size="14" style="transform: rotate(90deg)" aria-hidden="true" /></el-button>
              <el-button v-if="!item.report && !item.agentMessage" class="messageAction" text circle :loading="deletingId === item.id" :disabled="locked || remoteRunning" aria-label="删除消息" title="删除消息" @click="emit('delete', item)"><icon-trash v-if="deletingId !== item.id" :size="14" /></el-button>
            </template>
          </div>
          <browserPanel v-if="browserMessages.tools.has(item.id)" v-show="showBrowser" class="browserPreview" :tools="browserMessages.tools.get(item.id)!" :directory="directory" :active="active && showBrowser" :live="item.id === browserMessages.liveMessageId" />
        </div>
      </div>
    </div>
    <el-button v-if="messages.length && !atLatestMessage" class="scrollBottom" circle aria-label="回到最新消息" title="回到最新消息" @click="messageVirtualizer.scrollToEnd()"><icon-arrow-down :size="18" /></el-button>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onUpdated, reactive, ref, watch, type ComponentPublicInstance } from "vue";
import { translate } from "@vidora/i18n/vue";
import { defaultRangeExtractor, observeElementRect, useVirtualizer } from "@tanstack/vue-virtual";
import { IconArrowDown, IconArrowFork, IconArrowUpRight, IconChevronDown, IconChevronRight, IconCopy, IconMovie, IconPencil, IconPhoto, IconTrash, IconUsersGroup, IconVector, IconX } from "@tabler/icons-vue";
import browserPanel from "@vidora/tool-browser/panel";
import { isBrowserTool } from "@vidora/tool-browser/client";
import type { AgentToolCall } from "@vidora/server/agent/types";
import chatItem from "./chatItem.vue";
import chatReasoning from "./chatReasoning.vue";
import thinkingMessage from "./thinkingMessage.vue";
import messageMarkdown from "@/components/messageMarkdown.vue";
import attachmentList from "../attachmentList.vue";
import mentionContent from "../mentionContent.vue";
import { mentionPlainText } from "../mentionText";
import toolMessage from "../toolMessage.vue";
import type { AgentMessage, AgentMessagePart } from "../types";

const props = defineProps<{ messages: AgentMessage[]; directory?: string; active: boolean; disabled: boolean; locked: boolean; busy: boolean; remoteRunning: boolean; compacting: boolean; editingId?: string; deletingId?: string; branchingId?: string; voiceActive: boolean }>();
const emit = defineEmits<{ fillPrompt: [prompt: string]; copy: [content: string]; edit: [message: AgentMessage]; branch: [message: AgentMessage]; delete: [message: AgentMessage]; cancelEdit: [] }>();
const openWorkspaceFile = inject<((directory: string, href: string) => void) | undefined>("openWorkspaceFile", undefined);
// 展开状态不依赖虚拟行是否挂载；用对应的用户消息 ID 兼容实时消息换成快照。
const expandedBlocks = reactive(new Map<string, { scopeId: string; number: number }>());
const scopeOf = (message: AgentMessage) => message.replyTo ?? message.id;
const blockKey = (scopeId: string, block: string) => `${scopeId}/${block}`;
const blockCollapsed = (scopeId: string, block: string) => !expandedBlocks.has(blockKey(scopeId, block));
let expansionNumber = 0;

function setBlockCollapsed(scopeId: string, block: string, collapsed: boolean) {
  const key = blockKey(scopeId, block);
  if (collapsed) expandedBlocks.delete(key);
  else if (!expandedBlocks.has(key)) expandedBlocks.set(key, { scopeId, number: ++expansionNumber });
}

const backgroundTurns = reactive(new Set<string>());
const liveTurn = computed(() => props.messages.findLast(message => message.role === "assistant" && message.streaming)?.replyTo);
const backgroundCollapsed = computed(() => !!liveTurn.value && backgroundTurns.has(liveTurn.value) && blockCollapsed(liveTurn.value, "background"));
const canMoveToBackground = computed(() => !!liveTurn.value && !backgroundCollapsed.value);

async function moveToBackground() {
  const turnId = liveTurn.value;
  if (!turnId) return;
  backgroundTurns.add(turnId);
  setBlockCollapsed(turnId, "background", true);
  await nextTick();
  if (!props.active || !atLatestMessage.value) return;
  messageList.value?.querySelector<HTMLButtonElement>(`[data-background-turn="${CSS.escape(turnId)}"] button`)?.focus({ preventScroll: true });
}

type ExecutionPart = Exclude<AgentMessagePart, { type: "text" }>;
function isExecutionPart(part: AgentMessagePart) {
  return part.type === "thinking" || (part.type === "tool" && !part.tool.question);
}

type BackgroundActivity = { turnId: string; anchorId: string; parts: ExecutionPart[]; streaming: boolean; thinking: boolean; tools: number; running: number; failed: number };
const backgroundActivities = computed(() => {
  const groups = new Map<string, BackgroundActivity>();
  if (!backgroundTurns.size) return groups;
  for (const message of props.messages) {
    const turnId = message.replyTo;
    if (!turnId || !backgroundTurns.has(turnId)) continue;
    let group = groups.get(turnId);
    if (!group) {
      group = { turnId, anchorId: message.id, parts: [], streaming: false, thinking: false, tools: 0, running: 0, failed: 0 };
      groups.set(turnId, group);
    }
    group.anchorId = message.id;
    group.streaming ||= !!message.streaming;
    for (const part of message.parts ?? []) {
      if (part.type === "text" || !isExecutionPart(part)) continue;
      group.parts.push(part);
      if (part.type === "thinking") group.thinking ||= !!part.streaming;
      else {
        group.tools++;
        if (part.tool.status === "running") group.running++;
        else if (part.tool.status === "error") group.failed++;
      }
    }
  }
  return new Map([...groups.values()].map(group => [group.anchorId, group]));
});

function activityTitle(activity: BackgroundActivity) {
  if (activity.running) return translate("{count} 个工具运行中", { count: activity.running });
  if (activity.tools) return translate("使用了 {count} 个工具", { count: activity.tools });
  return translate(activity.thinking ? "思考中…" : activity.parts.length ? "已思考" : "工作中…");
}

// 只合并可确定不需要用户交互的成功工具记录；未知插件、失败和确认卡留在对话主流。
const summaryTools = new Set(["skillOperator", "workspace", "getCanvas", "findCanvasNodes", "getCanvasNodes", "getCanvasEdges", "getNodeTools"]);
type ToolPart = Extract<AgentMessagePart, { type: "tool" }>;
function messageParts(parts: AgentMessagePart[] = [], backgrounded = false) {
  if (backgrounded) return parts.filter(part => !isExecutionPart(part));
  const rows: (AgentMessagePart | { type: "activity"; id: string; tools: ToolPart[] })[] = [];
  for (const part of parts) {
    if (part.type !== "tool" || part.tool.status !== "success" || part.tool.question || !summaryTools.has(part.tool.name)) {
      rows.push(part);
      continue;
    }
    const previous = rows.at(-1);
    if (previous?.type === "activity") previous.tools.push(part);
    else rows.push({ type: "activity", id: `summary:${part.tool.id}`, tools: [part] });
  }
  return rows.map(row => row.type === "activity" && row.tools.length === 1 ? row.tools[0]! : row);
}

const pinnedList = ref<HTMLUListElement>();
const pinnedBlocks = computed(() => {
  if (!expandedBlocks.size) return [];
  const scopes = new Set([...expandedBlocks.values()].map(block => block.scopeId));
  const titles = new Map<string, string>();
  for (const message of props.messages) {
    const scopeId = scopeOf(message);
    if (!scopes.has(scopeId)) continue;
    for (const part of message.parts ?? []) {
      if (part.type === "thinking" && !blockCollapsed(scopeId, `thinking:${part.id}`) && (part.streaming || part.content)) {
        titles.set(blockKey(scopeId, `thinking:${part.id}`), translate(part.streaming ? "思考中…" : "已思考"));
      } else if (part.type === "tool" && !part.tool.question && !blockCollapsed(scopeId, `tool:${part.tool.id}`)) {
        titles.set(blockKey(scopeId, `tool:${part.tool.id}`), part.tool.name || translate("工具调用"));
      }
    }
    if (!backgroundTurns.has(scopeId)) {
      for (const part of messageParts(message.parts)) {
        if (part.type === "activity" && !blockCollapsed(scopeId, part.id)) {
          titles.set(blockKey(scopeId, part.id), translate("使用了 {count} 个工具", { count: part.tools.length }));
        }
      }
    }
  }
  for (const activity of backgroundActivities.value.values()) {
    if ((activity.parts.length || activity.streaming) && !blockCollapsed(activity.turnId, "background")) {
      titles.set(blockKey(activity.turnId, "background"), activityTitle(activity));
    }
  }
  return [...expandedBlocks].flatMap(([key, block]) => {
    const title = titles.get(key);
    return title ? [{ key, number: block.number, title }] : [];
  });
});

async function closePinnedBlock(key: string) {
  const blocks = pinnedBlocks.value;
  const index = blocks.findIndex(block => block.key === key);
  const nextKey = (blocks[index + 1] ?? blocks[index - 1])?.key;
  expandedBlocks.delete(key);
  await nextTick();
  if (!props.active) return;
  const next = nextKey && pinnedList.value?.querySelector<HTMLButtonElement>(`[data-pinned-block="${CSS.escape(nextKey)}"]`);
  (next || messageList.value)?.focus({ preventScroll: true });
}

const browserMessages = computed(() => {
  const groups = new Map<string, { id: string; tools: AgentToolCall[] }>();
  let turnId: string | undefined;
  let liveMessageId: string | undefined;
  for (const message of props.messages) {
    if (message.role === "user") {
      const taskId = message.entryId ?? message.id;
      if (taskId !== turnId) {
        turnId = taskId;
        liveMessageId = undefined;
      }
      continue;
    }
    const taskId = message.replyTo;
    if (taskId && taskId !== turnId) {
      turnId = taskId;
      liveMessageId = undefined;
    }
    const tools = message.parts?.flatMap(part => part.type === "tool" && isBrowserTool(part.tool) ? [part.tool] : []);
    if (!tools?.length) continue;
    const replyId = turnId ?? message.id;
    let group = groups.get(replyId);
    if (!group) { group = { id: message.id, tools: [] }; groups.set(replyId, group); }
    group.tools.push(...tools);
    liveMessageId = group.id;
  }
  return { tools: new Map([...groups.values()].map(group => [group.id, group.tools])), liveMessageId };
});
// 同轮浏览器调用共用该轮首条浏览器消息底部的画面，原始工具记录仍完整保留。
const displayedMessages = computed(() => props.messages.filter(message => backgroundActivities.value.has(message.id) || browserMessages.value.tools.has(message.id)
  || message.role === "user" || message.error || message.report || message.agentMessage || message.attachments?.length || !message.parts?.length
  || (message.replyTo && backgroundTurns.has(message.replyTo) ? message.parts.some(part => !isExecutionPart(part))
    : message.parts.some(part => part.type !== "tool" || part.tool.question || !isBrowserTool(part.tool)))));
const messageList = ref<HTMLDivElement>();
const atLatestMessage = ref(true);
let messageListInitialized = false;
let messageScrollOffset = 0;
const messageKeys = computed(() => displayedMessages.value.map(item => item.id));
// ACT: 只常驻当前轮的实时画面，历史浏览器消息仍按需挂载，避免长对话累积连接和 DOM。
const retainedMessages = computed(() => displayedMessages.value.flatMap((item, index) => item.streaming || item.id === props.editingId || item.id === browserMessages.value.liveMessageId ? [index] : []));
const messageVirtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>(computed(() => {
  const keys = messageKeys.value;
  const retained = retainedMessages.value;
  return {
    count: keys.length,
    getScrollElement: () => messageList.value ?? null,
    getItemKey: (index: number) => keys[index]!,
    estimateSize: () => 240,
    overscan: 3,
    paddingStart: 12,
    anchorTo: "end" as const,
    followOnAppend: true,
    scrollEndThreshold: 48,
    measureElement: (element, _entry, instance) => {
      const height = props.active ? element.offsetHeight : 0;
      if (height) return height;
      // active 先于祖先 v-show 恢复；隐藏时不能把零高度写入缓存。
      const index = instance.indexFromElement(element);
      return instance.itemSizeCache.get(instance.options.getItemKey(index)) ?? instance.options.estimateSize(index);
    },
    // ACT: v-show 隐藏时保留视口与行高，避免零尺寸清空正在输入的工具表单。
    observeElementRect: (instance, onChange) => observeElementRect(instance, rect => { if (rect.height) onChange(rect); }),
    rangeExtractor: range => [...new Set([...defaultRangeExtractor(range), ...retained])].sort((left, right) => left - right),
    onChange(instance) {
      if (!messageListInitialized || !props.active || !messageList.value?.clientHeight) return;
      atLatestMessage.value = instance.isAtEnd();
      messageScrollOffset = instance.scrollOffset ?? 0;
    },
  };
}));
const visibleMessages = computed(() => messageVirtualizer.value.getVirtualItems().flatMap(row => {
  const item = displayedMessages.value[row.index];
  if (!item) return [];
  const scopeId = scopeOf(item);
  const backgrounded = backgroundTurns.has(scopeId);
  return [{ row, item, scopeId, activity: backgroundActivities.value.get(item.id), backgrounded, showBrowser: !backgrounded || !blockCollapsed(scopeId, "background") }];
}));
async function showLatest(callId?: string) {
  if (!callId) { messageVirtualizer.value.scrollToEnd(); return true; }
  const index = displayedMessages.value.findIndex(message => message.parts?.some(part => part.type === "tool" && part.tool.question?.callId === callId));
  if (index < 0) { messageVirtualizer.value.scrollToEnd(); return false; }
  messageVirtualizer.value.scrollToIndex(index, { align: "start" });
  const selector = `[data-question-call-id="${CSS.escape(callId)}"]`;
  // 切会话后，虚拟行可能要等浏览器处理滚动再挂载；只等待短暂几帧，不拦住用户操作。
  for (let frame = 0; frame < 4 && props.active; frame++) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    if (!props.active) return false;
    const card = messageList.value?.querySelector<HTMLElement>(selector);
    if (!card) continue;
    card.scrollIntoView({ block: "nearest" });
    card.focus({ preventScroll: true });
    return true;
  }
  return false;
}
defineExpose({ showLatest, canMoveToBackground, backgroundCollapsed, moveToBackground });
// Vue 适配层未在尺寸更新后调用此钩子；占位高度提交后补偿被浏览器截断的滚动。
onUpdated(() => messageVirtualizer.value._willUpdate());
let messageMeasurePending = false;

function measureMessage(element: Element | ComponentPublicInstance | null) {
  const instance = messageVirtualizer.value;
  if (!(element instanceof HTMLDivElement) || !props.active || !element.offsetHeight || !atLatestMessage.value || !element.dataset.liveMessage) {
    instance.measureElement(element instanceof HTMLDivElement ? element : null);
    return;
  }
  const index = instance.indexFromElement(element);
  const height = element.offsetHeight;
  const changed = instance.itemSizeCache.get(instance.options.getItemKey(index)) !== height;
  instance.measureElement(element);
  // 滚动期间库可能跳过同步测量；在本次 DOM 提交内校正，避免画面随换行先下移再被拉回。
  instance.resizeItem(index, height);
  if (!changed || messageMeasurePending) return;
  messageMeasurePending = true;
  void nextTick(() => {
    messageMeasurePending = false;
    if (props.active && atLatestMessage.value) instance.scrollToEnd();
  });
}

watch([() => props.active, messageList], async ([active, element]) => {
  if (!active || !element) return;
  await nextTick();
  if (!props.active) return;
  if (!messageListInitialized || atLatestMessage.value) messageVirtualizer.value.scrollToEnd();
  else messageVirtualizer.value.scrollToOffset(messageScrollOffset);
  messageListInitialized = true;
}, { immediate: true, flush: "post" });
const welcomeSuggestions = [
  { label: "搭建创作画布", description: "把创意串成清晰的节点流程", icon: IconVector, prompt: "帮我搭建一个创作画布，先和我确认需要的节点与流程。" },
  { label: "梳理故事分镜", description: "拆解故事，安排画面与镜头", icon: IconMovie, prompt: "帮我把故事整理成分镜，先和我确认故事内容、时长和画面风格。" },
  { label: "生成图片素材", description: "为角色和场景寻找视觉方向", icon: IconPhoto, prompt: "帮我生成图片素材，先和我确认画面内容、风格和使用的模型。" },
];
</script>

<style lang="scss">
.agentConversation {
  .messageViewport {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;

    .pinnedBlocks {
      position: sticky;
      top: 0;
      z-index: 2;
      flex: 0 0 auto;
      max-height: min(148px, 24vh);
      overflow-y: auto;
      overscroll-behavior: contain;
      margin: 0;
      padding: 3px 12px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      background: var(--el-bg-color);
      list-style: none;

      .pinnedBlock {
        display: flex;
        align-items: center;
        gap: 6px;
        min-height: 30px;
        font-size: 12px;

        .pinnedNumber {
          color: var(--el-text-color-secondary);
          font-variant-numeric: tabular-nums;
        }

        .pinnedTitle {
          flex: 1;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .pinnedClose {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          flex-shrink: 0;
          min-height: 28px;
          padding: 0 6px;
          border: 0;
          border-radius: var(--ui-radius);
          background: transparent;
          color: var(--el-text-color-regular);
          font: inherit;
          cursor: pointer;

          &:hover { background: var(--el-fill-color-light); }
          &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -1px; }
        }
      }
    }

    .messageList {
      --agentLogDetailMaxHeight: none;
      --agentLogDetailOverscrollY: auto;
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      overflow-anchor: none;
      scrollbar-gutter: stable;
    }

    .messageSpace {
      position: relative;
      width: 100%;
    }

    .scrollBottom {
      position: absolute;
      right: 16px;
      bottom: 12px;
      z-index: 1;
    }

    .welcomeMessage {
      display: flex;
      flex-direction: column;
      gap: 11px;
      padding: 20px 13px 13px;
      color: var(--el-text-color-primary);

      .welcomeHeader {
        display: flex;
        align-items: center;
        gap: 12px;

        .welcomeIcon {
          display: grid;
          place-items: center;
          flex-shrink: 0;
          width: 34px;
          height: 34px;
          border-radius: var(--ui-radius-large);
          background: var(--el-color-primary-light-9);
          color: var(--vidora-accent-text, var(--el-color-primary));

          .welcomeLogo {
            width: 24px;
            height: 24px;
          }
        }

        .welcomeLabel { margin: 0 0 4px; font-size: 12px; color: var(--el-text-color-secondary); }
        h3 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; }
      }

      .welcomeDescription { margin: 0; font-size: 13px; line-height: 1.7; color: var(--el-text-color-regular); }

      .welcomeSuggestions {
        display: flex;
        flex-direction: column;
        gap: 6px;

        .welcomeSuggestion {
          height: auto;
          margin: 0;
          padding: 8px;
          border: 1px solid var(--el-border-color-lighter);
          text-align: left;
          white-space: normal;
          line-height: 1.5;

          > span { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; }
          svg { flex-shrink: 0; color: var(--el-text-color-secondary); }
          .suggestionContent {
            display: flex;
            flex: 1;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
            strong { font-size: 13px; font-weight: 500; }
            span { font-size: 12px; color: var(--el-text-color-secondary); }
          }
          .suggestionArrow { color: var(--el-text-color-placeholder); }
        }
      }

      .welcomeHint { margin: 0; font-size: 12px; line-height: 1.6; color: var(--el-text-color-secondary); }
    }

    .messageRow {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      box-sizing: border-box;
      padding: 0 12px 12px;

      @media (hover: hover) {
        &:not(:hover):not(:has(:focus-visible)) {
          .messageActions {
            opacity: 0;
            pointer-events: none;
          }
        }
      }

      .messageActions {
        display: flex;
        align-items: center;
        gap: 4px;
        margin-top: 4px;

        .el-button {
          margin: 0;

          .tabler-icon {
            flex-shrink: 0;
          }
        }

        .messageAction {
          width: 24px;
          height: 24px;
          padding: 0;
          color: var(--el-text-color-secondary);
        }
      }

      .browserPreview { margin-top: 6px; }

      &.userMessage .messageActions {
        justify-content: flex-end;
      }

      &.editingMessage .messageContent {
        width: 100%;
        max-width: 100%;
        padding: 0;
        background: transparent;
      }
    }

    .chatItem--user {
      justify-content: flex-end;

      .messageContent {
        width: auto;
        max-width: 88%;
        padding: 7px 10px;
        border-radius: calc(var(--ui-radius) * 1.25);
        background: color-mix(in srgb, var(--el-text-color-secondary) 12%, var(--el-bg-color));
      }
    }

    .messageContent {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      overflow-wrap: anywhere;
      color: var(--el-text-color-primary);

      &.executionMessage { flex: 1; }

      .executionEntry {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        padding: 2px 0;
        font-size: 12px;
        line-height: 1.5;
      }

      .messageReasoning {
        padding-top: 0;

        .t-collapse-panel__wrapper {
          background: transparent;

          .t-collapse-panel__header {
            padding: 2px 0;
            font-size: 13px;
            line-height: 20px;
          }

          .t-collapse-panel__icon {
            width: 16px;
            height: 20px;
            margin-right: 6px;
            color: var(--el-text-color-secondary);
          }

          .t-collapse-panel__body {
            background: transparent;

            .t-collapse-panel__content {
              padding: 4px 0 4px 22px;
              background: transparent;
              color: var(--el-text-color-secondary);
            }
          }
        }
      }

      .activityFailure { color: var(--el-color-danger); }

      .messageText {
        white-space: pre-wrap;
        font-size: 13px;
        line-height: 1.6;
      }

      .messageError {
        color: var(--el-color-danger);
        font-size: 12px;
      }

      .reportHeader {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--el-text-color-secondary);
        font-size: 12px;
      }

      .messageMarkdown {
        display: block;
        min-width: 0;
        max-width: 100%;
        font-size: 13px;
        line-height: 1.6;
      }
    }
  }
}
</style>
