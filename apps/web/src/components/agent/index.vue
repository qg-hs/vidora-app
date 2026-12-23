<template>
  <section v-show="visible" class="agent">
    <agentMenu
      :key="conversationKey"
      :name="name"
      :history="history"
      :sessionFile="sessionFile"
      :parentFile="selectedConversation?.parentFile"
      :subAgents="selectedConversation?.subAgents"
      :loading="loading || historyLoading || recoveringHistory"
      @open-sub-agent="selectConversation"
      @back="backToParent"
      @new-chat="newConversation"
      @history="loadHistory(!initialized)"
      @select="selectConversation"
      @rename="renameConversation"
      @remove="removeConversation"
      @close="visible = false">
      <template #actions><slot name="menuActions" /></template>
    </agentMenu>
    <div v-if="recoveringHistory" class="agentHistoryStatus" role="status">{{ translate('正在重新连接工作区对话…') }}</div>
    <conversation
      v-for="item in conversations"
      v-show="item.key === conversationKey"
      :key="item.key"
      :ref="instance => setConversationRef(item, instance)"
      :active="visible && item.key === conversationKey"
      :initialSession="item.session"
      :initialModel="item.initialModel"
      :sessionFile="item.file"
      :disabled="loading || !initialized"
      :branchingId="branchingId"
      @session="setSessionFile(item, $event)"
      @snapshot="syncConversation(item, $event)"
      @branch="newConversation({ file: item.file, message: $event })"
      @event="receiveAgentEvent"
      @detached="files => detachConversations(files)"
      @workState="item.workState = $event"
      @showQuestion="openBackground(item)"
      @sent="updateConversationName(item, $event)" />
    <teleport to="body">
      <div v-if="!visible && backgroundConversation" class="agentBackground" :aria-label="translate('后台对话')">
        <el-button round :title="backgroundConversation.workState?.canvasPath || backgroundConversation.name" @click="openBackground(backgroundConversation)">
          <span class="backgroundTaskName">{{ backgroundConversation.name }}</span>
          <span class="backgroundTaskState"> · {{ backgroundAction }}</span>
        </el-button>
      </div>
    </teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from "vue";
import axios from "axios";
import { translate } from "@vidora/i18n/vue";
import { ElMessage } from "element-plus";
import { useWorkspaceStore } from "@/stores/workspace";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { stopAgent } from "@/lib/agentControl";
import { waitForControlValue } from "@/lib/mcpControl";
import type { AgentConversation, AgentHistory, AgentMessage, AgentWorkState } from "./types";
import type { AgentEvent, AgentMention, AgentSubAgent } from "@vidora/server/agent/types";
import agentMenu from "./menu.vue";
import conversation from "./conversation.vue";

const visible = defineModel<boolean>({ default: false });
type OpenConversation = { key: number; name: string; file?: string; parentFile?: string; runId?: string; retiredRunIds: Set<string>; subAgents: AgentSubAgent[]; session: AgentConversation | null; nameIsDefault: boolean; initialModel?: string; workState?: AgentWorkState };
// ACT: 会话实例保留到工作区关闭，让切换后的回复继续接收流式内容。
const conversations = ref<OpenConversation[]>([]);
const conversationKey = ref(0);
const selectedConversation = computed(() => conversations.value.find(item => item.key === conversationKey.value));
const backgroundConversation = computed(() => conversations.value.find(item => item.workState?.question)
  ?? conversations.value.find(item => item.workState?.active));
const backgroundAction = computed(() => {
  const state = backgroundConversation.value?.workState;
  if (state?.question) return translate("查看待确认");
  if (state?.canvasPath) {
    const name = state.canvasPath.split("/").at(-1)?.replace(/\.json$/i, "") || state.canvasPath;
    return translate("打开原画布：{name}", { name });
  }
  return state?.label || translate("对话已结束");
});
// ACT: 新对话是现有自动命名逻辑使用的保留值；标题按当前界面语言显示，服务端返回的翻译名不参与判断。
const name = computed(() => {
  const item = selectedConversation.value;
  if (!item || item.nameIsDefault) return translate("新对话");
  return item.name || translate("新对话");
});
const sessionFile = computed(() => selectedConversation.value?.file);
const workspaceStore = useWorkspaceStore();
let projectDirectory = workspaceStore.project?.directory;
const history = ref<AgentHistory[]>([]);
const loading = ref(false);
const branchingId = ref<string>();
const historyLoading = ref(false);
const initialized = ref(false);
const recoveringHistory = ref(false);
let historyRetryTimer: ReturnType<typeof setTimeout> | undefined;
let historyRetryDelay = 1500;
let requestId = 0;
let nextConversationKey = 0;
const conversationRefs = new Map<number, InstanceType<typeof conversation>>();
const pendingEvents = new Map<number, AgentEvent[]>();

function captureMentionInsertion() {
  const key = conversationKey.value;
  const directory = workspaceStore.project?.directory;
  const ready = initialized.value;
  const insert = ready ? conversationRefs.get(key)?.captureMentionInsertion() : undefined;
  return async (mention: AgentMention) => {
    if (!directory || directory !== workspaceStore.project?.directory || (ready && key !== conversationKey.value)) throw new Error(translate("引用失败，请重试"));
    visible.value = true;
    // 首次从画布引用时，等待 Agent 恢复历史会话，避免写入尚未初始化的临时会话。
    if (!ready) await waitForControlValue(() => initialized.value ? conversationKey.value : undefined, AbortSignal.timeout(20_000));
    await nextTick();
    const target = ready ? insert : conversationRefs.get(conversationKey.value)?.captureMentionInsertion();
    if (!target || !visible.value || directory !== workspaceStore.project?.directory || (ready && key !== conversationKey.value)) throw new Error(translate("引用失败，请重试"));
    await target(mention);
  };
}

defineExpose({ captureMentionInsertion });

async function openBackground(item: OpenConversation) {
  const question = item.workState?.question;
  const canvasPath = item.workState?.canvasPath;
  conversationKey.value = item.key;
  visible.value = true;
  const target = question && question.sessionFile !== item.file ? await selectConversation(question.sessionFile) : item;
  if (!target || !visible.value || conversationKey.value !== target.key) return;
  const view = conversationRefs.get(target.key);
  if (!question && canvasPath) await view?.openWaitingCanvas(canvasPath);
  if (visible.value && conversationKey.value === target.key) await view?.showLatest(question?.callId);
}

function detachConversations(files: string[]) {
  for (const item of conversations.value) if (item.file && files.includes(item.file)) conversationRefs.get(item.key)?.detachForwarded();
}

function showConversation(session: AgentConversation | null, activate = true) {
  const existing = session && conversations.value.find(item => item.file === session.file);
  if (existing) {
    if (activate) conversationKey.value = existing.key;
    return existing;
  }
  const key = ++nextConversationKey;
  const item = { key, name: session?.name || "新对话", file: session?.file, parentFile: session?.parentFile, runId: session?.runId, retiredRunIds: new Set<string>(), subAgents: session?.subAgents ?? [], session, nameIsDefault: !session?.messages.length };
  conversations.value.push(item);
  if (activate) conversationKey.value = key;
  return conversations.value[conversations.value.length - 1]!;
}

function setConversationRef(item: OpenConversation, instance: Element | ComponentPublicInstance | null) {
  if (!instance) { conversationRefs.delete(item.key); return; }
  const view = instance as InstanceType<typeof conversation>;
  conversationRefs.set(item.key, view);
  for (const event of pendingEvents.get(item.key) ?? []) view.receiveEvent(event);
  pendingEvents.delete(item.key);
}

function deliverEvent(item: OpenConversation, event: AgentEvent) {
  const view = conversationRefs.get(item.key);
  if (view) view.receiveEvent(event);
  else {
    const events = pendingEvents.get(item.key) ?? [];
    events.push(event);
    pendingEvents.set(item.key, events);
  }
}

function receiveAgentEvent(event: AgentEvent) {
  if (event.type === "subAgent") {
    const child = conversations.value.find(item => item.file === event.agent.file);
    if (event.agent.runId && child?.retiredRunIds.has(event.agent.runId)) return;
    const currentRunId = child && (conversationRefs.get(child.key)?.getRunId() ?? child.runId);
    if (currentRunId && event.agent.runId && currentRunId !== event.agent.runId) return;
    const parent = conversations.value.find(item => item.file === event.agent.parentFile);
    if (!parent) return;
    const current = parent.subAgents.find(agent => agent.file === event.agent.file);
    if (current) Object.assign(current, event.agent);
    else parent.subAgents.push(event.agent);
    if (event.agent.status === "running" && !current && !child) {
      showConversation({ ...event.agent, parentFile: parent.file, messages: [], running: true }, false);
    }
    return;
  }
  if (event.type === "subAgentEvent") {
    const child = conversations.value.find(item => item.file === event.file);
    if (!child) {
      receiveAgentEvent(event.event);
      return;
    }
    const currentRunId = conversationRefs.get(child.key)?.getRunId();
    if (currentRunId) setConversationRun(child, currentRunId);
    if (child.retiredRunIds.has(event.runId)) return;
    if (event.event.type === "session") {
      if (event.event.file !== event.file || event.event.runId !== event.runId) return;
      setConversationRun(child, event.runId);
    } else if (child.runId && child.runId !== event.runId) return;
    if (event.event.type === "error") {
      const agent = conversations.value.find(item => item.file === child.parentFile)?.subAgents.find(agent => agent.file === event.file);
      if (agent?.status === "running") Object.assign(agent, { status: "cancelled", result: event.event.message });
    }
    if (event.event.type === "done" || event.event.type === "error") {
      child.retiredRunIds.add(event.runId);
      child.runId = undefined;
    }
    deliverEvent(child, event.event);
    return;
  }
  if (event.type === "report") {
    const parent = conversations.value.find(item => item.file === event.parentFile);
    if (parent) deliverEvent(parent, event);
  }
  if (event.type === "agentMessage") {
    const recipient = conversations.value.find(item => item.file === event.toFile);
    if (recipient) deliverEvent(recipient, event);
  }
}

function backToParent() {
  const file = selectedConversation.value?.parentFile;
  if (file) void selectConversation(file);
}

function updateConversationName(item: OpenConversation, prompt: string) {
  if (!item.nameIsDefault) return;
  item.name = prompt.slice(0, 80);
  item.nameIsDefault = false;
  const entry = history.value.find(entry => entry.file === item.file);
  if (entry) entry.name = item.name;
}

function setSessionFile(item: OpenConversation, file: string) {
  item.file = file;
  const runId = conversationRefs.get(item.key)?.getRunId();
  if (runId) setConversationRun(item, runId);
  if (item.parentFile) return;
  if (!history.value.some(entry => entry.file === file)) {
    history.value.unshift({ file, name: item.name, modified: new Date().toISOString(), messageCount: 0 });
  }
}

function setConversationRun(item: OpenConversation, runId: string) {
  // 已结束的 runId 保留到会话关闭，拒绝另一条转发流的迟到事件。
  if (item.retiredRunIds.has(runId)) return;
  if (item.runId && item.runId !== runId) item.retiredRunIds.add(item.runId);
  item.runId = runId;
}

function syncConversation(item: OpenConversation, session: AgentConversation) {
  if (session.file !== item.file) return;
  if (session.runId) setConversationRun(item, session.runId);
  else if (item.runId) {
    item.retiredRunIds.add(item.runId);
    item.runId = undefined;
  }
  item.name = session.name;
  if (session.messages.some(message => message.role === "user")) item.nameIsDefault = false;
  item.subAgents = session.subAgents ?? [];
  const entry = history.value.find(entry => entry.file === session.file);
  if (entry) entry.name = session.name;
}

async function newConversation(source?: { file?: string; message: AgentMessage }) {
  if (loading.value || historyLoading.value) return;
  const directory = workspaceStore.project?.directory;
  if (!directory) return ElMessage.warning("请先打开项目");
  if (source && (!source.file || !(source.message.entryId || source.message.replyTo))) return ElMessage.warning("消息尚未保存，请稍后创建分支");
  const initialModel = conversationRefs.get(conversationKey.value)?.getSelectedModel();
  const currentRequest = ++requestId;
  const errorMessage = source ? "创建对话分支失败" : "新建对话失败";
  branchingId.value = source?.message.id;
  loading.value = true;
  try {
    const { data } = await axios.post<{ code: number; data: AgentConversation; message?: string }>(source ? "/api/agent/branch" : "/api/agent/create", {
      directory,
      ...(source ? { sessionFile: source.file, ...(source.message.entryId ? { entryId: source.message.entryId } : { replyTo: source.message.replyTo }) } : {}),
    }, { headers: { "x-vidora-workspace": "1" } });
    if (data.code !== 200) throw new Error(data.message || errorMessage);
    if (currentRequest !== requestId) return;
    const session = data.data;
    history.value.unshift({ file: session.file, name: session.name, modified: new Date().toISOString(), messageCount: session.messages.length });
    showConversation(session).initialModel = initialModel;
    initialized.value = true;
  } catch (error) {
    if (currentRequest === requestId) ElMessage.error(axios.isAxiosError(error)
      ? error.response?.data?.message || errorMessage
      : error instanceof Error ? error.message : errorMessage);
  } finally {
    if (currentRequest === requestId) {
      loading.value = false;
      branchingId.value = undefined;
    }
  }
}

async function readConversation(directory: string, file: string) {
  const { data } = await axios.get<{ code: number; data: AgentConversation; message?: string }>("/api/agent/get", {
    params: { directory, sessionFile: file }, headers: { "x-vidora-workspace": "1" }, timeout: 8000,
  });
  if (data.code !== 200) throw new Error(data.message || "读取对话失败");
  return data.data;
}

async function loadHistory(openLatest = false) {
  const directory = workspaceStore.project?.directory;
  if (!directory || loading.value || historyLoading.value) return;
  clearTimeout(historyRetryTimer);
  const currentRequest = ++requestId;
  historyLoading.value = true;
  loading.value = openLatest;
  try {
    const { data } = await axios.get<{ code: number; data: AgentHistory[]; message?: string }>("/api/agent/list", {
      params: { directory }, headers: { "x-vidora-workspace": "1" }, timeout: 8000,
    });
    if (data.code !== 200) throw new Error(data.message || "读取历史对话失败");
    if (currentRequest !== requestId) return;
    history.value = data.data;
    // 首条回复结束前会话可能尚未落盘，仍允许从历史菜单切回。
    for (const item of conversations.value) if (item.file) setSessionFile(item, item.file);
    if (openLatest) {
      const latest = data.data.find(item => item.running) ?? data.data[0];
      const session = !workspaceStore.pendingAgentMessage && latest ? await readConversation(directory, latest.file) : null;
      if (currentRequest !== requestId) return;
      showConversation(session);
      initialized.value = true;
    }
    recoveringHistory.value = false;
    historyRetryDelay = 1500;
  } catch (error) {
    if (currentRequest !== requestId || (openLatest && !visible.value)) return;
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (openLatest && visible.value && !initialized.value && axios.isAxiosError(error) && (!status || status >= 500 || status === 408 || status === 429)) {
      recoveringHistory.value = true;
      historyRetryTimer = setTimeout(() => { if (currentRequest === requestId && visible.value && !initialized.value) void loadHistory(true); }, historyRetryDelay);
      historyRetryDelay = Math.min(historyRetryDelay * 2, 10000);
    } else {
      recoveringHistory.value = false;
      ElMessage.error(error instanceof Error ? error.message : "读取历史对话失败");
    }
  } finally {
    if (currentRequest === requestId) {
      historyLoading.value = false;
      loading.value = false;
    }
  }
}

async function selectConversation(file: string) {
  const directory = workspaceStore.project?.directory;
  if (!directory) return;
  if (file === sessionFile.value) return selectedConversation.value;
  if (loading.value || historyLoading.value) return;
  const existing = conversations.value.find(item => item.file === file);
  if (existing) {
    conversationKey.value = existing.key;
    return existing;
  }
  const currentRequest = ++requestId;
  loading.value = true;
  try {
    const session = await readConversation(directory, file);
    if (currentRequest !== requestId) return;
    const item = showConversation(session);
    initialized.value = true;
    return item;
  } catch (error) {
    if (currentRequest === requestId) ElMessage.error(error instanceof Error ? error.message : "读取对话失败");
  } finally {
    if (currentRequest === requestId) loading.value = false;
  }
}

async function renameConversation(file: string, value: string) {
  const directory = workspaceStore.project?.directory;
  const item = history.value.find(item => item.file === file);
  const nextName = value.trim();
  if (!directory || loading.value || historyLoading.value || (!item && file !== sessionFile.value)) return;
  if (!nextName || nextName.length > 80) return ElMessage.warning("请输入 1–80 个字符的对话名称");
  if (nextName === (file === sessionFile.value ? name.value : item?.name)) return;
  const currentRequest = ++requestId;
  loading.value = true;
  try {
    const { data } = await axios.patch<{ code: number; data: { name: string }; message?: string }>("/api/agent/rename", {
      directory, sessionFile: file, name: nextName,
    }, { headers: { "x-vidora-workspace": "1" } });
    if (data.code !== 200) throw new Error(data.message || "重命名对话失败");
    if (currentRequest !== requestId) return;
    if (item) item.name = data.data.name;
    const opened = conversations.value.find(item => item.file === file);
    if (opened) {
      opened.name = data.data.name;
      opened.nameIsDefault = false;
    }
  } catch (error) {
    if (currentRequest === requestId) ElMessage.error(axios.isAxiosError(error)
      ? error.response?.data?.message || "重命名对话失败"
      : error instanceof Error ? error.message : "重命名对话失败");
  } finally {
    if (currentRequest === requestId) loading.value = false;
  }
}

async function removeConversation(file: string) {
  const directory = workspaceStore.project?.directory;
  if (!directory || loading.value || historyLoading.value || history.value.length <= 1 || !history.value.some(item => item.file === file)) return;
  if (!/^[\w-]+\.jsonl$/.test(file)) return ElMessage.error("对话文件名无效");
  const currentRequest = ++requestId;
  loading.value = true;
  try {
    await useWorkspaceFiles(directory).remove(`.agent/sessions/${file}`);
    if (currentRequest !== requestId) return;
    history.value = history.value.filter(item => item.file !== file);
    if (file === sessionFile.value) {
      showConversation(null);
      initialized.value = true;
    }
    conversations.value = conversations.value.filter(item => item.file !== file);
  } catch (error) {
    if (currentRequest === requestId) ElMessage.error(axios.isAxiosError(error)
      ? error.response?.data?.message || "移除历史对话失败"
      : error instanceof Error ? error.message : "移除历史对话失败");
  } finally {
    if (currentRequest === requestId) loading.value = false;
  }
}

function stopProject(directory = projectDirectory) {
  if (!directory) return;
  const stops = [...conversationRefs.values()].map(view => view.beginProjectStop());
  void stopAgent(directory, stops.flatMap(stop => stop.runIds)).then(() => {
    for (const stop of stops) stop.finish(true);
  }).catch(error => {
    for (const stop of stops) stop.finish(false);
    ElMessage.error(error instanceof Error ? error.message : "停止生成失败，请重试");
  });
}

watch(() => workspaceStore.project?.directory, directory => {
  if (projectDirectory && projectDirectory !== directory) stopProject(projectDirectory);
  projectDirectory = directory;
  requestId++;
  clearTimeout(historyRetryTimer);
  historyRetryDelay = 1500;
  recoveringHistory.value = false;
  history.value = [];
  conversations.value = [];
  conversationRefs.clear();
  pendingEvents.clear();
  initialized.value = false;
  loading.value = false;
  branchingId.value = undefined;
  historyLoading.value = false;
  showConversation(null);
  if (directory) void loadHistory(true);
}, { immediate: true, flush: "sync" });
watch(visible, active => {
  if (active && !initialized.value) void loadHistory(true);
  if (!active) {
    clearTimeout(historyRetryTimer);
    recoveringHistory.value = false;
  }
});
function retryHistoryOnline() {
  if (visible.value && !initialized.value) void loadHistory(true);
}
window.addEventListener("online", retryHistoryOnline);
onBeforeUnmount(() => {
  requestId++;
  clearTimeout(historyRetryTimer);
  window.removeEventListener("online", retryHistoryOnline);
});

</script>

<style scoped lang="scss">
.agent {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  padding-bottom: 4px;
  overflow: hidden;
  font-size: 13px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}

.agentBackground {
  position: fixed;
  z-index: 1000;
  right: 20px;
  bottom: 24px;

  :deep(.el-button) {
    max-width: calc(100vw - 40px);

    > span { min-width: 0; }
  }

  .backgroundTaskName {
    max-width: clamp(5rem, 32vw, 14rem);
  }

  .backgroundTaskName,
  .backgroundTaskState {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.agentHistoryStatus {
  padding: 4px 12px;
  color: var(--el-text-color-secondary);
}
</style>
