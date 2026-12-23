<template>
  <div class="agentConversation">
    <messageList
      ref="messageView"
      :messages="messages"
      :directory="directory"
      :active="active"
      :disabled="disabled"
      :locked="locked"
      :busy="busy"
      :remoteRunning="remoteRunning"
      :compacting="compacting"
      :editingId="editingId"
      :deletingId="deletingId"
      :branchingId="branchingId"
      :voiceActive="voiceActive"
      @fillPrompt="input?.fillPrompt($event)"
      @copy="copyMessage"
      @edit="input?.editMessage($event)"
      @branch="!locked && !remoteRunning && emit('branch', $event)"
      @delete="deleteMessage"
      @cancelEdit="input?.cancelEdit()" />
    <div v-if="compacting" class="compactionStatus" role="status">
      <el-icon class="is-loading" aria-hidden="true"><icon-loader-2 :size="14" /></el-icon>
      <span>正在压缩上下文…</span>
    </div>
    <div v-if="workState?.active && (!messageView?.backgroundCollapsed || workState.question || workState.canvasPath !== undefined || reconnecting || waitingCanvasReceipt)" class="workStatus">
      <span class="workStatusLabel" role="status" :title="workState.canvasPath || workState.label">{{ workState.label }}</span>
      <div class="workStatusActions">
        <el-button v-if="workState.question" text size="small" @click="emit('showQuestion')">{{ translate('查看待确认') }}</el-button>
        <el-button v-if="workState.canvasPath && openWorkspaceCanvas" text size="small" :loading="openingWaitingCanvas" @click="openWaitingCanvas(workState.canvasPath)">{{ translate('打开原画布') }}</el-button>
        <el-button v-if="messageView?.canMoveToBackground" text size="small" @click="messageView?.moveToBackground()">{{ translate('移至后台') }}</el-button>
      </div>
    </div>
    <section v-if="queuedMessages.length" class="messageQueue" aria-label="排队消息">
      <div class="queueHeader">
        <span>排队消息</span>
        <el-button text size="small" :disabled="queueLocked" :loading="clearingQueue" @click="clearPendingQueue">清空队列</el-button>
      </div>
      <div v-for="(message, index) in queuedMessages" :key="index" class="queueMessage">
        <icon-list-details class="queueIcon" :size="14" aria-hidden="true" />
        <span v-if="message.steering" class="queueLabel">引导</span>
        <p class="queueContent" :title="message.content">{{ message.content }}</p>
      </div>
    </section>
    <messageInput
      ref="input"
      v-model:selectedModel="selectedModel"
      v-model:reasoningEffort="reasoningEffort"
      v-model:editingId="editingId"
      v-model:voiceActive="voiceActive"
      v-model:restoringAttachment="restoringAttachment"
      :active="active"
      :modelAvailable="!!selectedModelChoice"
      :disabled="disabled || compacting || (busy && (!sessionFile || !remoteRunning))"
      :busy="busy"
      :submitting="submitting"
      :remoteRunning="remoteRunning"
      :stopping="stopping || projectStops > 0"
      :deletingId="deletingId"
      :directory="directory"
      :contextUsage="contextUsage"
      :stats="stats"
      :contextWindow="contextWindow"
      @submit="submitMessage"
      @stop="stopMessage" />
  </div>
</template>

<script setup lang="ts">
import { safeStringify } from "@vidora/tools-scaffold/runtime";
import { locale, translate } from "@vidora/i18n/vue";
import { computed, inject, nextTick, onBeforeUnmount, reactive, ref, watch } from "vue";
import axios from "axios";
import { IconListDetails, IconLoader2 } from "@tabler/icons-vue";
import { ElMessage } from "element-plus";
import { getReadableFileExtension, getReadableFileMimeType } from "@vidora/server/documentFormats";
import { useNodeModelSelection } from "@vidora/nodes-scaffold/nodeAi";
import { notifyWorkspaceFilesChanged } from "@vidora/nodes-scaffold/workspaceFiles";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { onAgentStopped, stopAgent } from "@/lib/agentControl";
import { writeClipboardText } from "@/lib/clipboard";
import { showNotification } from "@/lib/notification";
import { modelChoices, refreshModelChoices } from "@/stores/settings";
import { useWorkspaceStore } from "@/stores/workspace";
import type { AgentAttachment, AgentConversation, AgentMessage, AgentWorkState } from "./types";
import type { AgentEvent, AgentPendingQuestion, AgentQueue, AgentSessionStatus, AgentWorkspaceChanges, CanvasClaimResult, CanvasReceiptStatus } from "@vidora/server/agent/types";
import { createConversationStream, createReplyStream, readAgentEvents } from "./replyStream";
import { mentionPlainText } from "./mentionText";
import type { CanvasContext } from "@vidora/tool-canvas/runtime";
import messageList from "./conversation/messageList.vue";
import messageInput from "./conversation/messageInput.vue";

const props = defineProps<{ active: boolean; initialSession: AgentConversation | null; initialModel?: string; sessionFile?: string; disabled: boolean; branchingId?: string }>();
const emit = defineEmits<{ session: [file: string]; sent: [prompt: string]; event: [event: AgentEvent]; branch: [message: AgentMessage]; snapshot: [session: AgentConversation]; showQuestion: []; workState: [state: AgentWorkState | undefined]; detached: [files: string[]] }>();
const workspaceStore = useWorkspaceStore();
const directory = workspaceStore.project?.directory;
const createCanvasContext = inject<(() => CanvasContext | undefined) | undefined>("canvas", undefined);
const openWorkspaceCanvas = inject<((directory: string, canvasPath: string) => Promise<void>) | undefined>("openWorkspaceCanvas", undefined);
const messages = ref<AgentMessage[]>((props.initialSession?.messages ?? []).map(message => ({ ...message })));
const stream = createConversationStream(messages);
const remoteRunning = ref(props.initialSession?.running ?? false);
const reconnecting = ref(false);
const waitingCanvasPath = ref<string>();
const waitingCanvasReceipt = ref(false);
const openingWaitingCanvas = ref(false);
const pendingQuestion = ref<AgentPendingQuestion>();
const lastWorkError = ref(false);
const stats = ref(props.initialSession?.stats);
const contextUsage = ref(props.initialSession?.contextUsage);
const busy = ref(false);
const submitting = ref(false);
const queue = ref<AgentQueue>(props.initialSession?.queue ?? { runId: "", revision: 0, steering: [], followUp: [] });
const clearingQueue = ref(false);
const queuedMessages = computed(() => [
  ...queue.value.steering.map(content => ({ content, steering: true })),
  ...queue.value.followUp.map(content => ({ content, steering: false })),
]);
const stopping = ref(false);
const projectStops = ref(0);
const compacting = ref(false);
const deletingId = ref<string>();
const restoringAttachment = ref(false);
const messageView = ref<InstanceType<typeof messageList>>();
const input = ref<InstanceType<typeof messageInput>>();
const voiceActive = ref(false);
const locked = computed(() => props.disabled || busy.value || submitting.value || stopping.value || projectStops.value > 0 || deletingId.value !== undefined || restoringAttachment.value || voiceActive.value);
const editingId = ref<string>();
const queueLocked = computed(() => !props.active || props.disabled || submitting.value || stopping.value || projectStops.value > 0
  || compacting.value || deletingId.value !== undefined || restoringAttachment.value || voiceActive.value || editingId.value !== undefined);
let controller: AbortController | undefined;
let queueController: AbortController | undefined;
let runId = props.initialSession?.runId;
// 新一轮结束后仍保留标识，避免旧 HTTP 流重新取得回复归并权。
let lastSessionRunId = runId;
const pendingRunIds = new Set<string>();
let connected = false;
const receivingForwardedStream = ref(false);
const canvasOwner = crypto.randomUUID();
const canvasResults = new Map<string, string>();
const canvasExecutions = new Set<string>();
let recoveringCanvasCalls = false;
let unconfirmedMessage: AgentMessage | undefined;
let filesRunId: string | undefined;
let filesRevision: number | undefined;
let lastWorkspaceFallbackRunId: string | undefined;
const workState = computed<AgentWorkState | undefined>(() => {
  if (!remoteRunning.value && !busy.value) return lastWorkError.value ? { active: false, label: translate("任务未完成") } : undefined;
  if (reconnecting.value) return { active: true, label: translate("连接中断，正在重连…") };
  const parts = messages.value.findLast(message => message.role === "assistant" && message.streaming)?.parts ?? [];
  const tools = parts.filter(part => part.type === "tool");
  const localQuestion = tools.find(part => part.tool.status === "running" && part.tool.question)?.tool.question;
  const question = pendingQuestion.value ?? (localQuestion && props.sessionFile ? { sessionFile: props.sessionFile, callId: localQuestion.callId } : undefined);
  if (question) return { active: true, label: translate("等待你的确认"), question };
  if (waitingCanvasPath.value !== undefined) {
    const canvasPath = waitingCanvasPath.value;
    const name = canvasPath.split("/").at(-1)?.replace(/\.json$/i, "");
    return { active: true, canvasPath, label: name ? translate("等待打开画布：{name}", { name }) : translate("等待打开原画布") };
  }
  if (waitingCanvasReceipt.value) return { active: true, label: translate("等待画布操作回执…") };
  if (tools.length) return { active: true, label: translate("工作中 · 已调用 {count} 个工具", { count: tools.length }) };
  return { active: true, label: parts.some(part => part.type === "thinking" && part.streaming) ? translate("思考中…") : translate("工作中…") };
});
watch(workState, state => emit("workState", state), { immediate: true });
const pendingMessage = props.initialSession?.parentFile ? undefined : workspaceStore.pendingAgentMessage;
const selectedModel = ref(pendingMessage?.model ?? (props.initialSession?.providerId && props.initialSession.modelId
  ? JSON.stringify([props.initialSession.providerId, props.initialSession.modelId]) : props.initialModel ?? ""));
const reasoningEffort = ref(pendingMessage?.reasoningEffort ?? props.initialSession?.thinkingLevel ?? "");
const selectedModelChoice = useNodeModelSelection(modelChoices, selectedModel);
const contextWindow = computed(() => contextUsage.value?.contextWindow ?? selectedModelChoice.value?.contextWindow ?? 262144);
function applyQueue(next: AgentQueue) {
  if (!runId || next.runId !== runId || (next.runId === queue.value.runId && next.revision <= queue.value.revision)) return;
  queue.value = { runId: next.runId, revision: next.revision, steering: next.steering, followUp: next.followUp };
}

function clearQueue() {
  queue.value = { ...queue.value, steering: [], followUp: [] };
}

function applyWorkspaceChanges(change: AgentWorkspaceChanges) {
  if (!directory || directory !== workspaceStore.project?.directory) return;
  if (filesRunId === change.runId && filesRevision !== undefined && change.revision <= filesRevision) return;
  filesRunId = change.runId;
  filesRevision = change.revision;
  if (change.full || change.paths.length) notifyWorkspaceFilesChanged({ directory, paths: change.paths, full: change.full });
}

function finishStreamingMessages() {
  for (const message of messages.value) {
    if (message.role === "assistant" && message.streaming) createReplyStream(message).finish();
  }
}

function applyEvent(event: AgentEvent) {
  switch (event.type) {
    case "subAgent":
    case "subAgentEvent": emit("event", event); break;
    case "report":
      if (event.parentFile !== props.sessionFile) { emit("event", event); break; }
      if (!messages.value.some(message => message.id === event.id)) messages.value.push({
        id: event.id, role: "assistant", content: event.content,
        parts: [{ id: event.id, type: "text", content: event.content }], report: { file: event.file, name: event.name },
      });
      break;
    case "agentMessage":
      if (event.toFile !== props.sessionFile) { emit("event", event); break; }
      if (!messages.value.some(message => message.id === event.id)) messages.value.push({
        id: event.id, role: "assistant", content: event.content,
        parts: [{ id: event.id, type: "text", content: event.content }],
        agentMessage: { fromFile: event.fromFile, fromName: event.fromName, toFile: event.toFile, toName: event.toName, startsTurn: event.startsTurn },
      });
      if (event.startsTurn) stream.receive(event);
      break;
    case "compaction": compacting.value = event.active; break;
    case "queue": applyQueue(event); break;
    case "session":
      if (runId !== event.runId) {
        stream.finish();
        finishStreamingMessages();
        compacting.value = false;
        clearQueue();
      }
      runId = event.runId;
      lastSessionRunId = event.runId;
      emit("session", event.file);
      break;
    case "stats": stats.value = event.stats; contextUsage.value = event.contextUsage; break;
    default: stream.receive(event);
  }
}

function receiveEvent(event: AgentEvent) {
  if (event.type === "session") lastWorkError.value = false;
  else if (event.type === "error") lastWorkError.value = true;
  if (event.type === "done" || event.type === "error") {
    receivingForwardedStream.value = false;
    remoteRunning.value = false;
    runId = undefined;
    compacting.value = false;
    clearQueue();
  } else if (["session", "userMessage", "text", "thinking", "tool", "queue", "compaction", "stats"].includes(event.type)) {
    receivingForwardedStream.value = true;
    if (["session", "userMessage", "text", "thinking", "tool"].includes(event.type)) remoteRunning.value = true;
  }
  applyEvent(event);
  if (event.type === "done" || event.type === "error") {
    // 历史快照尚未接入实时归并器时，也要结束其中保留的生成状态。
    finishStreamingMessages();
  }
}

function detachForwarded() {
  if (!receivingForwardedStream.value) return;
  receivingForwardedStream.value = false;
  reconnecting.value = true;
  remoteRunning.value = true;
}

async function showLatest(callId?: string) {
  await nextTick();
  if (!props.active) return;
  if (await messageView.value?.showLatest(callId) || !callId || !props.active || !directory || !props.sessionFile) return;
  const sessionFile = props.sessionFile;
  try {
    const { data } = await axios.get<{ data: AgentSessionStatus }>("/api/agent/status", {
      params: { directory, sessionFile }, headers: { "x-vidora-workspace": "1" }, timeout: 8000,
    });
    if (!props.active || props.sessionFile !== sessionFile) return;
    pendingQuestion.value = data.data.pendingQuestion;
    if (data.data.pendingQuestion?.callId !== callId) ElMessage.info(translate("这张确认卡已处理或不再等待，已刷新状态"));
    else if (!await messageView.value?.showLatest(callId) && props.active) ElMessage.info(translate("确认卡仍在等待，暂时未定位，请稍后重试"));
  } catch {
    if (props.active && props.sessionFile === sessionFile) ElMessage.warning(translate("暂时无法刷新确认状态，请检查连接后重试"));
  }
}

async function openWaitingCanvas(path: string) {
  if (!directory || !path || path !== waitingCanvasPath.value || !openWorkspaceCanvas || openingWaitingCanvas.value) return;
  openingWaitingCanvas.value = true;
  try { await openWorkspaceCanvas(directory, path); }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : translate("无法打开原画布")); }
  finally { openingWaitingCanvas.value = false; }
}

function showRecoveredFailure(failure: NonNullable<AgentSessionStatus["recentFailure"]>) {
  lastWorkError.value = true;
  const previous = messages.value.at(-1);
  if (previous?.id === failure.runId || (previous?.role === "assistant" && previous.error === failure.message)) return;
  messages.value.push({ id: failure.runId, role: "assistant", content: "", error: failure.message });
}

defineExpose({ receiveEvent, detachForwarded, showLatest, openWaitingCanvas, beginProjectStop, getRunId: () => runId, getSelectedModel: () => selectedModel.value,
  captureMentionInsertion: () => input.value?.captureMentionInsertion() });

const observedSessionFile = computed(() => (props.active || remoteRunning.value) && !props.disabled && directory === workspaceStore.project?.directory
  && !busy.value && !receivingForwardedStream.value && !stopping.value && !projectStops.value ? props.sessionFile : undefined);

watch(observedSessionFile, (sessionFile, _, onCleanup) => {
  if (!directory || !sessionFile) return;
  const request = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let snapshotRevision: number | undefined;
  let snapshotRunId: string | undefined;
  const current = () => !request.signal.aborted && !controller && observedSessionFile.value === sessionFile;
  const options = { params: { directory, sessionFile }, headers: { "x-vidora-workspace": "1" }, signal: request.signal, timeout: 8000 };
  onCleanup(() => { request.abort(); clearTimeout(timer); });

  async function refresh() {
    const observedRunId = runId;
    const workspaceFallbackRunId = observedRunId ?? filesRunId;
    let delay = 1500;
    try {
      const { data } = await axios.get<{ data: AgentSessionStatus }>("/api/agent/status", { ...options, params: { ...options.params, runId: observedRunId, canvasOwner, filesRunId, filesRevision } });
      if (!current() || runId !== observedRunId) return;
      const status = data.data;
      if (status.workspaceChanges) applyWorkspaceChanges(status.workspaceChanges);
      else if (directory && directory === workspaceStore.project?.directory && status.workspaceFilesStale
        && workspaceFallbackRunId && workspaceFallbackRunId !== lastWorkspaceFallbackRunId) {
        lastWorkspaceFallbackRunId = workspaceFallbackRunId;
        notifyWorkspaceFilesChanged({ directory, paths: [], full: true });
      }
      const wasRunning = remoteRunning.value;
      reconnecting.value = false;
      pendingQuestion.value = status.pendingQuestion;
      waitingCanvasPath.value = undefined;
      waitingCanvasReceipt.value = status.waitingCanvasReceipt === true;
      if (status.running && status.runId) {
        lastWorkError.value = false;
        if (status.runId !== runId) {
          stream.finish();
          finishStreamingMessages();
          runId = status.runId;
          lastSessionRunId = runId;
          emit("session", options.params.sessionFile);
        }
        applyQueue(status.queue);
        compacting.value = status.compacting;
        remoteRunning.value = true;
        const calls = status.canvasCalls ?? [];
        const currentCanvasId = createCanvasContext?.()?.id;
        waitingCanvasPath.value = calls.find(call => call.canvasId !== currentCanvasId)?.canvasId;
        // 正文和确认卡的快照不等待画布长任务或回执重试。
        if (calls.length || canvasResults.size) void recoverCanvasCalls(calls, request.signal).catch(() => {
          if (current()) reconnecting.value = true;
        });
        if (status.runId === snapshotRunId && status.revision !== undefined && status.revision === snapshotRevision) return;
      }
      if (!wasRunning && !status.running) {
        if (status.recentFailure) showRecoveredFailure(status.recentFailure);
        return;
      }
      const { data: snapshot } = await axios.get<{ data: AgentConversation }>("/api/agent/get", options);
      if (!current()) return;
      const session = snapshot.data;
      // 状态请求可能先看到已登记、尚未进入 SDK 的运行；不以空历史覆盖正在接管的任务。
      if (status.running && !session.running) return;
      snapshotRunId = status.runId;
      snapshotRevision = status.revision;
      const expanded = new Set(messages.value.flatMap(message => message.parts?.flatMap(part => part.type !== "text" && part.collapsed === false ? [`${message.replyTo}:${part.id}`] : []) ?? []));
      stream.finish();
      messages.value = session.messages.map(message => ({ ...message, parts: message.parts?.map(part =>
        part.type !== "text" && expanded.has(`${message.replyTo}:${part.id}`) ? { ...part, collapsed: false } : part) }));
      stats.value = session.stats;
      contextUsage.value = session.contextUsage;
      runId = session.runId;
      if (runId) lastSessionRunId = runId;
      compacting.value = status.running && status.compacting;
      if (session.queue && runId) applyQueue(session.queue);
      else clearQueue();
      remoteRunning.value = session.running ?? false;
      if (!remoteRunning.value) {
        if (observedRunId) pendingRunIds.delete(observedRunId);
        canvasResults.clear();
        const message = unconfirmedMessage;
        unconfirmedMessage = undefined;
        if (message && !session.messages.some(item => item.role === "user" && item.content === message.content)) {
          messages.value.push({ ...message, error: translate("服务端未确认收到这条消息，请核对后再重试") });
        }
        if (status.recentFailure) showRecoveredFailure(status.recentFailure);
      }
      emit("snapshot", session);
    } catch (error) {
      if (current() && remoteRunning.value) reconnecting.value = true;
      delay = 4000;
    } finally {
      if (current() && remoteRunning.value) timer = setTimeout(refresh, delay);
    }
  }
  void refresh();
}, { immediate: true });

function submitMessage(mode?: "steer" | "followUp") {
  if (busy.value || remoteRunning.value) return sendQueuedMessage(mode ?? "followUp");
  return sendMessage(editingId.value ? messages.value.find(item => item.id === editingId.value) : undefined);
}

async function sendQueuedMessage(streamingBehavior: "steer" | "followUp") {
  const instance = input.value;
  const draft = instance?.getDraft();
  const prompt = draft?.prompt.trim();
  const model = selectedModelChoice.value;
  const expectedRunId = runId;
  const sessionFile = props.sessionFile;
  if (!props.active || props.disabled || submitting.value || stopping.value || projectStops.value > 0 || compacting.value
    || deletingId.value || restoringAttachment.value || voiceActive.value || editingId.value || !instance || !draft || !prompt) return;
  if (draft.attachments.length || draft.mentionedIds.length) return ElMessage.warning("生成中的排队和引导仅支持文字，附件和提及请在本轮结束后发送");
  if (!directory || !sessionFile || !expectedRunId) return ElMessage.warning("对话正在准备，请稍后发送");
  if (!model) return ElMessage.warning("请先选择模型");
  const requestController = new AbortController();
  const requestRunId = crypto.randomUUID();
  queueController = requestController;
  submitting.value = true;
  pendingRunIds.add(requestRunId);
  let accepted = false;
  try {
    await refreshModelChoices(true, requestController.signal);
    const currentModel = selectedModelChoice.value;
    if (!currentModel) throw new Error("请先选择模型");
    const response = await fetch("/api/agent", {
      method: "POST",
      headers: { "Accept-Language": locale.value, "Content-Type": "application/json", "x-vidora-workspace": "1" },
      body: JSON.stringify({ prompt, directory, sessionFile, runId: requestRunId, expectedRunId,
        providerId: currentModel.providerId, modelId: currentModel.modelId, thinkingLevel: reasoningEffort.value || undefined, streamingBehavior }),
      signal: requestController.signal,
    });
    // 队列快照由原回复流或状态刷新接管；这个短请求只确认接收。
    for await (const event of readAgentEvents(response, requestController.signal)) {
      if (event.type !== "accepted" || event.runId !== expectedRunId) continue;
      accepted = true;
      const currentDraft = instance.getDraft();
      if (input.value === instance && currentDraft.prompt === draft.prompt && !currentDraft.attachments.length && !currentDraft.mentionedIds.length) {
        await instance.clearDraft();
      }
    }
    if (!accepted) throw new Error("服务端未确认接收，请重试");
  } catch (error) {
    if (!accepted && !requestController.signal.aborted) {
      ElMessage.error(error instanceof Error ? error.message : "发送失败，请重试");
    }
  } finally {
    pendingRunIds.delete(requestRunId);
    queueController = undefined;
    submitting.value = false;
  }
}

async function copyMessage(content: string) {
  if (typeof content !== "string" || !content) return;
  try {
    await writeClipboardText(content);
    ElMessage.success("已复制");
  } catch {
    ElMessage.error("复制失败，请重试");
  }
}

async function clearPendingQueue() {
  const queueRunId = queue.value.runId;
  if (queueLocked.value || !directory || !props.sessionFile || !queueRunId || queueRunId !== runId) return;
  submitting.value = true;
  clearingQueue.value = true;
  try {
    const { data } = await axios.post<{ code: number; message?: string; data: AgentQueue }>("/api/agent/queue/clear",
      { directory, sessionFile: props.sessionFile, runId: queueRunId }, { headers: { "x-vidora-workspace": "1" }, timeout: 10000 });
    if (data.code !== 200) throw new Error(data.message || translate("清空队列失败"));
    applyQueue(data.data);
  } catch (error) {
    const detail = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
    ElMessage.error(detail || (error instanceof Error ? error.message : translate("清空队列失败")));
  } finally {
    clearingQueue.value = false;
    submitting.value = false;
  }
}

async function deleteMessage(item: AgentMessage) {
  if (locked.value || remoteRunning.value || item.streaming || item.report || item.agentMessage) return;
  deletingId.value = item.id;
  try {
    if (item.entryId || item.replyTo) {
      if (!directory || !props.sessionFile) throw new Error("请重新打开对话后再删除");
      const { data } = await axios.delete<{ code: number; data: AgentConversation; message?: string }>("/api/agent/message", {
        data: {
          directory, sessionFile: props.sessionFile,
          ...(item.replyTo ? { replyTo: item.replyTo } : { entryIds: [item.entryId!] }),
        },
        headers: { "x-vidora-workspace": "1" },
      });
      if (data.code !== 200) throw new Error(data.message || "删除消息失败");
      stats.value = data.data.stats;
      contextUsage.value = data.data.contextUsage;
    }
    messages.value = messages.value.filter(message => message.id !== item.id &&
      !(item.replyTo && message.role === "assistant" && !message.report && !message.agentMessage && message.replyTo === item.replyTo));
  } catch (error) {
    const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
    ElMessage.error(message || (error instanceof Error ? error.message : "删除消息失败"));
  } finally {
    deletingId.value = undefined;
  }
}

function abortRequest() {
  if (controller) remoteRunning.value = true;
  controller?.abort();
  queueController?.abort();
}

function beginProjectStop() {
  // 关闭窗口只清理本窗口发起或转发的运行，不取消从别的窗口观察到的任务。
  const ownedRunId = controller || receivingForwardedStream.value ? runId : undefined;
  const runIds = [...pendingRunIds, ...(ownedRunId ? [ownedRunId] : [])];
  const wasRunning = !!controller || !!ownedRunId;
  projectStops.value++;
  abortRequest();
  let finished = false;
  return {
    runIds,
    finish(success: boolean) {
      if (finished) return;
      finished = true;
      if (success) {
        for (const id of runIds) pendingRunIds.delete(id);
        // 项目停止已断开转发来源；本地主流仍由自己的 finally 收尾。
        if (!controller && ownedRunId && runId === ownedRunId) receiveEvent({ type: "done" });
      }
      else if (wasRunning) remoteRunning.value = true;
      projectStops.value--;
    },
  };
}

async function stopMessage() {
  if (!directory || stopping.value || projectStops.value > 0 || (!controller && !remoteRunning.value)) return;
  unconfirmedMessage = undefined;
  const runIds = [...pendingRunIds, ...(runId ? [runId] : [])];
  stopping.value = true;
  queueController?.abort();
  // 已建立的流继续接收子任务结束事件；准备阶段先取消，避免停止后才发出请求。
  if (!connected) abortRequest();
  try {
    await stopAgent(directory, runIds);
    for (const id of runIds) pendingRunIds.delete(id);
    // 原流自行收尾；观察窗口在停止后重新读取服务端状态和最终会话。
    if (!runId && !controller && !receivingForwardedStream.value) receiveEvent({ type: "done" });
  } catch (error) {
    remoteRunning.value = !!runId || pendingRunIds.size > 0;
    ElMessage.error(error instanceof Error ? error.message : "停止生成失败，请重试");
  } finally {
    stopping.value = false;
  }
}

async function uploadAttachments(attachments: AgentAttachment[], directory: string, signal: AbortSignal) {
  if (!attachments.some(item => item.file)) return;
  const files = useWorkspaceFiles(directory);
  for (const path of ["assets", "assets/chat"]) {
    await files.mkdir(path).catch(error => {
      if (error?.response?.data?.data?.code !== "EEXIST") throw error;
    });
    signal.throwIfAborted();
  }
  for (const attachment of attachments) {
    if (!attachment.file) continue;
    attachment.mimeType = getReadableFileMimeType(attachment.name, attachment.mimeType) ?? attachment.mimeType;
    const readableExtension = getReadableFileExtension(attachment.name, attachment.mimeType);
    const extension = readableExtension ? `.${readableExtension}` : attachment.name.match(/\.[a-zA-Z0-9]{1,10}$/)?.[0].toLowerCase() ?? "";
    const path = `assets/chat/${crypto.randomUUID()}${extension}`;
    await files.write(path, attachment.file, true, signal);
    attachment.path = path;
    attachment.file = undefined;
    signal.throwIfAborted();
  }
}

async function postCanvasResult(callId: string, body: string, signal: AbortSignal) {
  const response = await fetch("/api/agent/canvasResult", {
    method: "POST", headers: { "Accept-Language": locale.value, "Content-Type": "application/json", "x-vidora-workspace": "1" },
    body, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  const payload = await response.json().catch(() => null) as { data?: { status?: CanvasReceiptStatus }; message?: string } | null;
  if (!response.ok || !payload) throw new Error(payload?.message || "画布操作结果回传失败");
  const owned = canvasResults.delete(callId);
  if (owned && !signal.aborted && !stopping.value && (payload?.data?.status === "expired" || payload?.data?.status === "closed")) {
    ElMessage.warning(translate("画布结果未被接收，请先核对原画布，不要直接重试"));
  }
}

async function sendCanvasResult(event: Extract<AgentEvent, { type: "canvasCall" }>, canvasContext: CanvasContext | undefined, signal: AbortSignal) {
  const { callId } = event;
  if (canvasExecutions.has(callId)) return;
  canvasExecutions.add(callId);
  try {
    await executeCanvasCall(event, canvasContext, signal);
  } finally {
    canvasExecutions.delete(callId);
  }
}

async function recoverCanvasCalls(calls: NonNullable<AgentSessionStatus["canvasCalls"]>, signal: AbortSignal) {
  if (recoveringCanvasCalls) return;
  recoveringCanvasCalls = true;
  try {
    for (const [id, body] of canvasResults) await postCanvasResult(id, body, signal);
    for (const call of calls) {
      signal.throwIfAborted();
      const canvas = createCanvasContext?.();
      if (canvas && canvas.id === call.canvasId) await sendCanvasResult(call, canvas, signal);
    }
  } finally {
    recoveringCanvasCalls = false;
  }
}

async function executeCanvasCall(event: Extract<AgentEvent, { type: "canvasCall" }>, canvasContext: CanvasContext | undefined, signal: AbortSignal) {
  const { callId, canvasId } = event;
  const owner = canvasId === undefined ? undefined : canvasOwner;
  const execution = owner ? new AbortController() : undefined;
  const deadlineError = () => new Error(translate("画布执行期限已到，操作状态未知，请先核对原画布"));
  let executing = true;
  let executionTimer: ReturnType<typeof setTimeout> | undefined;
  let deadline = Infinity;
  function applyDeadline(at: number) {
    deadline = at;
    clearTimeout(executionTimer);
    if (!Number.isFinite(at)) return;
    const left = at - performance.now();
    if (left <= 0) execution?.abort(deadlineError());
    else executionTimer = setTimeout(() => execution?.abort(deadlineError()), left);
  }
  async function claim(renew = false) {
    const sentAt = performance.now();
    const response = await fetch("/api/agent/canvasClaim", {
      method: "POST", headers: { "Content-Type": "application/json", "x-vidora-workspace": "1" },
      body: JSON.stringify({ directory, callId, canvasId, owner, renew: renew || undefined }), signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    });
    if (!response.ok) throw new Error("未能认领画布操作");
    const { data } = await response.json() as { data?: CanvasClaimResult };
    if (!data?.claimed) return;
    // 从发请求时扣减整段往返时间，不依赖前后端墙上时钟一致。
    return Number.isFinite(data.remainingMs) ? sentAt + Math.max(0, data.remainingMs) : Infinity;
  }
  if (owner) {
    if (!canvasContext || canvasContext.id !== canvasId) throw new Error("等待打开原画布");
    const saved = canvasResults.get(callId);
    if (saved) return postCanvasResult(callId, saved, signal);
    const grantedUntil = await claim();
    if (grantedUntil === undefined) return;
    applyDeadline(grantedUntil);
  }
  const renewal = execution && event.name === "transcribeAudio" ? setInterval(() => {
    void claim(true).then(grantedUntil => {
      if (!executing || signal.aborted || execution.signal.aborted) return;
      if (grantedUntil === undefined) execution.abort(new Error(translate("转写租约已失效")));
      else applyDeadline(grantedUntil);
    }).catch(() => { /* 短暂断线由后续续期接回；服务端负责判定真正过期。 */ });
  }, 20000) : undefined;
  let body: string;
  try {
    signal.throwIfAborted();
    if (!canvasContext || (canvasId !== undefined && canvasContext.id !== canvasId)) throw Object.assign(new Error("原画布已切换，未执行操作"), { code: "CANVAS_UNAVAILABLE" });
    if (performance.now() >= deadline) execution?.abort(deadlineError());
    const callSignal = execution ? AbortSignal.any([signal, execution.signal]) : signal;
    callSignal.throwIfAborted();
    const result = await canvasContext.call(event, callSignal);
    body = safeStringify({ directory, callId, owner, result: result ?? null });
  } catch (error) {
    const unavailable = execution?.signal.aborted || (error as { code?: string })?.code === "CANVAS_UNAVAILABLE";
    body = safeStringify({ directory, callId, owner, error: (error instanceof Error && error.message ? error.message : translate("画布操作失败")).slice(0, 8000), unavailable });
  } finally {
    executing = false;
    clearInterval(renewal);
    clearTimeout(executionTimer);
  }
  if (owner) canvasResults.set(callId, body);
  if (owner && signal.aborted) return;
  try {
    if (signal.aborted) body = safeStringify({ directory, callId, owner, error: translate("画布操作已取消"), cancelled: true });
    await postCanvasResult(callId, body, signal.aborted ? AbortSignal.timeout(5000) : signal);
  } catch (error) {
    // 局部停止也可能发生在回传途中，不能因此断开父任务的流。
    if (!signal.aborted) throw error;
  }
}

async function sendMessage(source?: AgentMessage) {
  const instance = input.value;
  const draft = instance?.getDraft();
  const editing = source && editingId.value === source.id;
  const prompt = (source && !editing ? source.content : (draft?.prompt ?? "")).trim();
  const attachments = reactive((source && !editing ? source.attachments ?? [] : draft?.attachments ?? []).map(item => ({ ...item })));
  const mentionedIds = source && !editing ? (source.mentions ?? []).filter(mention => prompt.includes(`{{mention:${mention.id}}}`)).map(mention => mention.id)
    : draft?.mentionedIds ?? [];
  const references = source && !editing ? source.mentions ?? [] : draft?.mentions ?? [];
  const mentions = references.filter(mention => mentionedIds.includes(mention.id)).map(mention => ({ ...mention }));
  if (mentionedIds.some(id => !mentions.some(mention => mention.id === id))) return ElMessage.warning("存在无法读取的提及，请删除后重新选择");
  if (!source && editingId.value !== undefined) return;
  const resendIndex = source ? messages.value.findIndex(item => item.id === source.id) : -1;
  if (source && (source.role !== "user" || resendIndex < 0)) return;
  const resendFrom = source ? source.entryId ?? messages.value.slice(resendIndex + 1).find(item => item.role === "user" && item.entryId)?.entryId : undefined;
  if (locked.value || !instance || (!prompt && !attachments.length)) return;
  const model = selectedModelChoice.value;
  if (!directory) return ElMessage.warning("请先打开项目");
  if (!model) return ElMessage.warning("请先选择模型");

  const requestController = new AbortController();
  lastWorkError.value = false;
  const requestRunId = crypto.randomUUID();
  const wasRemoteRunning = remoteRunning.value;
  const initialSessionRunId = lastSessionRunId;
  const isSuperseded = () => lastSessionRunId !== initialSessionRunId && lastSessionRunId !== requestRunId;
  const canvasContext = createCanvasContext?.();
  controller = requestController;
  if (!remoteRunning.value) runId = requestRunId;
  connected = false;
  busy.value = true;
  compacting.value = false;
  const reply = reactive<AgentMessage>({ id: crypto.randomUUID(), role: "assistant", content: "", parts: [], streaming: true });
  const userMessage = reactive<AgentMessage>({ id: crypto.randomUUID(), role: "user", content: prompt, attachments, mentions });
  let ownsStream = !remoteRunning.value;
  let forwarded = false;
  if (!source) {
    messages.value.push(userMessage);
    if (ownsStream) messages.value.push(reply);
  }
  let accepted = false;
  if (ownsStream) stream.begin(reply);
  const handledCanvasCalls = new Set<string>();
  const notifiedQuestions = new Set<string>();
  const liveQuestions = new Map<string, AgentPendingQuestion>();
  const forwardedFiles = new Set<string>();
  // ACT: 保留到本流结束，停止后才读到的缓冲调用也不能再执行。
  const stoppedRunIds = new Set<string>();
  let canvasCall: { controller: AbortController; runIds: string[] } | undefined;
  const unlistenStop = onAgentStopped(runIds => {
    for (const id of runIds) stoppedRunIds.add(id);
    if (canvasCall?.runIds.some(id => stoppedRunIds.has(id))) canvasCall.controller.abort();
  });
  try {
    if (!source) await instance.clearDraft();
    requestController.signal.throwIfAborted();
    await uploadAttachments(attachments, directory, requestController.signal);
    await refreshModelChoices(true, requestController.signal);
    const currentModel = selectedModelChoice.value;
    if (!currentModel) throw new Error("请先选择模型");
    let sessionFile = props.sessionFile;
    if (!sessionFile) {
      const { data } = await axios.post<{ data: AgentConversation }>("/api/agent/create", { directory }, {
        headers: { "x-vidora-workspace": "1" }, signal: requestController.signal,
      });
      sessionFile = data.data.file;
      emit("session", sessionFile);
    }
    if (!isSuperseded()) remoteRunning.value = true;
    pendingRunIds.add(requestRunId);
    const response = await fetch("/api/agent", {
      method: "POST",
      headers: { "Accept-Language": locale.value, "Content-Type": "application/json", "x-vidora-workspace": "1" },
      body: JSON.stringify({ prompt, mentions, attachments: attachments.map(({ name, path, mimeType }) => ({ name, path, mimeType })), directory, runId: requestRunId, recoverable: true, providerId: currentModel.providerId, modelId: currentModel.modelId, thinkingLevel: reasoningEffort.value || undefined, sessionFile, resendFrom, canvas: canvasContext ? { id: canvasContext.id, tools: canvasContext.tools } : undefined }),
      signal: requestController.signal,
    });
    connected = response.ok;
    for await (const event of readAgentEvents(response, requestController.signal, 70000)) {
      if (isSuperseded() && !["subAgent", "subAgentEvent", "report", "agentMessage", "workspaceFilesChanged"].includes(event.type)) {
        if (event.type === "userMessage") {
          const existing = messages.value.find(message => message.role === "user" && message.entryId === event.id);
          const message: AgentMessage = existing ?? (!accepted ? userMessage : { id: event.id, role: "user", content: event.content ?? "" });
          Object.assign(message, { entryId: event.id, content: event.content ?? message.content, attachments: event.attachments, mentions: event.mentions });
          if (!existing && message !== userMessage) messages.value.push(message);
          if (message === userMessage) {
            if (!accepted) reply.replyTo = event.id;
            accepted = true;
          }
        }
        continue;
      }
      // 子任务复用发起委派时的画布与取消通道，界面切换不改变工具执行目标。
      let toolEvent: AgentEvent = event;
      let questionFile = sessionFile;
      const canvasRunIds: string[] = [requestRunId];
      while (toolEvent.type === "subAgentEvent") {
        canvasRunIds.push(toolEvent.runId);
        forwardedFiles.add(toolEvent.file);
        questionFile = toolEvent.file;
        toolEvent = toolEvent.event;
      }
      if (toolEvent.type === "workspaceFilesChanged") {
        if (toolEvent.runId && toolEvent.revision !== undefined) applyWorkspaceChanges({ runId: toolEvent.runId, revision: toolEvent.revision, paths: toolEvent.paths });
        else if (directory === workspaceStore.project?.directory) notifyWorkspaceFilesChanged({ directory, paths: toolEvent.paths });
        continue;
      }
      if (toolEvent.type === "question") {
        liveQuestions.set(`${questionFile}/${toolEvent.toolCallId}`, { sessionFile: questionFile, callId: toolEvent.callId });
        pendingQuestion.value = liveQuestions.values().next().value;
        if (!notifiedQuestions.has(toolEvent.callId) && !stopping.value && !projectStops.value
          && !requestController.signal.aborted && !canvasRunIds.some(id => stoppedRunIds.has(id))) {
          notifiedQuestions.add(toolEvent.callId);
          void showNotification({ title: "维景", body: translate("工具正在等待你的确认") })
            .catch(error => console.warn("系统通知发送失败", error));
        }
      }
      if (toolEvent.type === "tool" && toolEvent.tool.status !== "running") {
        if (liveQuestions.delete(`${questionFile}/${toolEvent.tool.id}`)) pendingQuestion.value = liveQuestions.values().next().value;
        if (toolEvent.tool.name === "installMarketPlugin" && toolEvent.tool.status === "success" && toolEvent.tool.result) {
          const result = JSON.parse(toolEvent.tool.result);
          if (result.installed === true) {
            const { type, name } = result;
            window.dispatchEvent(new CustomEvent("vidora:plugin-installed", { detail: { type, name } }));
            if (type === "ext") window.dispatchEvent(new CustomEvent("vidora:ext-updated", { detail: { name } }));
          }
        }
      }
      if (toolEvent.type === "error" || toolEvent.type === "done") {
        for (const [id, question] of liveQuestions) if (question.sessionFile === questionFile) liveQuestions.delete(id);
        pendingQuestion.value = liveQuestions.values().next().value;
      }
      if (toolEvent.type === "canvasCall") {
        if (handledCanvasCalls.has(toolEvent.callId)) throw new Error("收到重复的画布调用");
        handledCanvasCalls.add(toolEvent.callId);
        canvasCall = { controller: new AbortController(), runIds: canvasRunIds };
        if (canvasRunIds.some(id => stoppedRunIds.has(id))) canvasCall.controller.abort();
        try {
          await sendCanvasResult(toolEvent, canvasContext, AbortSignal.any([requestController.signal, canvasCall.controller.signal]));
        } finally { canvasCall = undefined; }
        continue;
      }
      switch (event.type) {
        case "accepted":
          runId = event.runId;
          remoteRunning.value = true;
          forwarded = true;
          if (ownsStream) stream.finish();
          messages.value = messages.value.filter(message => message !== userMessage && message !== reply);
          break;
        case "userMessage":
          runId = requestRunId;
          remoteRunning.value = true;
          if (!accepted) {
            if (!ownsStream) {
              messages.value.push(reply);
              stream.begin(reply);
            }
            userMessage.entryId = event.id;
            reply.replyTo = event.id;
            if (source) {
              messages.value.splice(resendIndex, messages.value.length - resendIndex, userMessage, reply);
              stats.value = undefined;
              contextUsage.value = undefined;
              await instance.restoreEditingDraft();
            }
            accepted = true;
            ownsStream = true;
            emit("sent", mentionPlainText(prompt, mentions) || attachments[0]?.name || "新对话");
          }
          applyEvent(event);
          break;
        case "stats":
          if (source && !accepted) break;
          applyEvent(event);
          break;
        case "done":
          if (!forwarded) applyEvent(event);
          break;
        default: applyEvent(event);
      }
    }
    if (ownsStream && !forwarded && !isSuperseded()) {
      remoteRunning.value = false;
      clearQueue();
    }
    pendingRunIds.delete(requestRunId);
    if (runId === requestRunId) runId = undefined;
    if (source && !accepted) throw new Error("服务端未确认重发，请重新打开对话后重试");
    if (!accepted) emit("sent", mentionPlainText(prompt, mentions) || attachments[0]?.name || "新对话");
    if (accepted && ownsStream && !forwarded && !isSuperseded() && !props.initialSession?.parentFile && !stopping.value && !projectStops.value
      && !requestController.signal.aborted && !stoppedRunIds.has(requestRunId)) {
      void showNotification({ title: "维景", body: translate("Agent 已完成回复") })
        .catch(error => console.warn("系统通知发送失败", error));
    }
  } catch (error) {
    if (!(error as { terminal?: boolean })?.terminal && pendingRunIds.has(requestRunId) && !isSuperseded()
      && !requestController.signal.aborted && !stoppedRunIds.has(requestRunId)) {
      reconnecting.value = true;
      remoteRunning.value = true;
      if (!accepted) unconfirmedMessage = userMessage;
      emit("detached", [...forwardedFiles]);
      return;
    }
    if ((error as { terminal?: boolean })?.terminal) {
      pendingRunIds.delete(requestRunId);
      if (!isSuperseded() && (!wasRemoteRunning || runId === requestRunId)) {
        remoteRunning.value = false;
        runId = undefined;
        clearQueue();
      }
    }
    const responseMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
    const stopped = requestController.signal.aborted || stoppedRunIds.has(requestRunId);
    if (!stopped && !isSuperseded()) lastWorkError.value = true;
    const message = stopped ? translate("已停止生成") : responseMessage || (error instanceof Error ? error.message : translate("发送失败，请重试"));
    if ((source && !accepted) || !ownsStream) { userMessage.error = message; ElMessage.error(message); }
    else if (isSuperseded()) {
      reply.error = message;
      reply.streaming = false;
      if (!messages.value.includes(reply)) { userMessage.error = message; ElMessage.error(message); }
    }
    else stream.receive({ type: "error", message });
  } finally {
    unlistenStop();
    // 恢复时保留上次看到的内容，随后用服务端快照更新，不重发原消息或取消待确认卡。
    if (ownsStream && !forwarded && !isSuperseded() && !reconnecting.value) stream.finish();
    if (!isSuperseded() && stoppedRunIds.has(requestRunId) && (!runId || runId === requestRunId)) {
      remoteRunning.value = false;
      runId = undefined;
      clearQueue();
    }
    if (!isSuperseded()) compacting.value = false;
    busy.value = false;
    if (!remoteRunning.value) {
      pendingQuestion.value = undefined;
      waitingCanvasPath.value = undefined;
      waitingCanvasReceipt.value = false;
      canvasResults.clear();
    }
    controller = undefined;
    connected = false;
  }
}

watch(() => !props.initialSession?.parentFile && props.active && !locked.value && !!input.value && !!createCanvasContext?.()
  && (!(busy.value || remoteRunning.value) || !workspaceStore.pendingAgentMessage?.attachments?.length) ? workspaceStore.pendingAgentMessage : null, async message => {
  const instance = input.value;
  if (!message || !instance || message.directory !== directory) return;
  const filled = await instance.fillPrompt(message.prompt, message.attachments ?? []);
  if (!filled || input.value !== instance || !props.active || workspaceStore.pendingAgentMessage !== message) return;
  workspaceStore.pendingAgentMessage = null;
  void submitMessage();
}, { flush: "post" });

onBeforeUnmount(abortRequest);
</script>

<style lang="scss">
.agentConversation {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;

  .compactionStatus {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 6px;
    margin: 0 12px 8px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .messageQueue {
    flex-shrink: 0;
    max-height: 160px;
    margin: 0 24px -1px;
    border: 1px solid var(--el-border-color-light);
    border-bottom: 0;
    border-radius: 14px 14px 0 0;
    background: var(--el-fill-color-extra-light);
    overflow-y: auto;

    .queueHeader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 10px;
      border-bottom: 1px solid var(--el-border-color-extra-light);
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    .queueMessage {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 5px 10px;
      color: var(--el-text-color-regular);
      font-size: 12px;

      & + .queueMessage { border-top: 1px solid var(--el-border-color-extra-light); }

      .queueIcon {
        flex-shrink: 0;
        color: var(--el-text-color-secondary);
      }

      .queueLabel { color: var(--el-text-color-secondary); }

      .queueContent {
        flex: 1;
        min-width: 0;
        margin: 0;
        overflow: hidden;
        line-height: 24px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

    }
  }
}

.workStatus {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 14px;
  color: var(--el-text-color-secondary);

  .workStatusLabel {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .workStatusActions { display: flex; flex-shrink: 0; }
}
</style>
