import { reactive, type Ref } from "vue";
import { throttle } from "lodash-es";
import type { AgentEvent } from "@vidora/server/agent/types";
import type { AgentMessage, AgentMessagePart } from "./types";

export async function* readAgentEvents<T extends { type: string; message?: unknown } = AgentEvent>(response: Response, signal: AbortSignal, idleTimeoutMs?: number) {
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw Object.assign(new Error(error?.message || `请求失败（${response.status}）`), { terminal: true });
  }
  if (!response.body) throw new Error("未收到响应流");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const cancelReader = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancelReader, { once: true });
  let pending = "";
  try {
    signal.throwIfAborted();
    while (true) {
      let expired = false;
      // 只计等待读取的时间；调用方处理画布工具时生成器暂停，不误判为断线。
      const timer = idleTimeoutMs ? setTimeout(() => { expired = true; cancelReader(); }, idleTimeoutMs) : undefined;
      const { value, done } = await reader.read().finally(() => clearTimeout(timer));
      if (expired) throw new Error("连接心跳已超时");
      signal.throwIfAborted();
      pending += value ?? "";
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      if (done) lines.push(pending);
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as T;
        if (event.type === "error") throw Object.assign(new Error(typeof event.message === "string" ? event.message : "请求失败"), { terminal: true });
        if (event.type === "done") return;
        yield event;
        signal.throwIfAborted();
      }
      if (done) throw new Error("连接已中断，请重试");
    }
  } finally {
    signal.removeEventListener("abort", cancelReader);
    cancelReader();
    reader.releaseLock();
  }
}

export function createReplyStream(reply: AgentMessage) {
  const parts = reply.parts!;
  let thinkingPart: Extract<AgentMessagePart, { type: "thinking" }> | undefined;
  let thinkingStartedAt = 0;
  let thinkingDuration = 0;
  const pendingContent = new Map<Exclude<AgentMessagePart, { type: "tool" }>, string>();
  // ACT: 合并 50 ms 内的文本增量，避免 Markdown 每个 token 都重新解析全文；结束时立即补齐。
  const flushContent = throttle(() => {
    for (const [part, content] of pendingContent) part.content = content;
    pendingContent.clear();
    if (thinkingPart) thinkingPart.duration = thinkingDuration + (performance.now() - thinkingStartedAt) / 1000;
  }, 50);

  function finishThinking() {
    if (!thinkingPart) return;
    flushContent.flush();
    thinkingPart.duration = thinkingDuration + (performance.now() - thinkingStartedAt) / 1000;
    thinkingPart.streaming = false;
    thinkingPart = undefined;
  }

  function receive(event: Extract<AgentEvent, { type: "text" | "thinking" | "tool" | "question" | "retry" }>) {
    if (event.type === "retry") {
      if (thinkingPart?.id.startsWith(event.blockPrefix)) thinkingPart = undefined;
      for (let index = parts.length - 1; index >= 0; index--) {
        const part = parts[index]!;
        if (!part.id.startsWith(event.blockPrefix)) continue;
        if (part.type !== "tool") pendingContent.delete(part);
        parts.splice(index, 1);
      }
      if (!pendingContent.size) flushContent.cancel();
      reply.content = parts.filter(part => part.type === "text").map(part => pendingContent.get(part) ?? part.content).join("\n\n");
      reply.error = undefined;
      return;
    }
    if (event.type === "question") {
      const part = parts.find(part => part.type === "tool" && part.tool.id === event.toolCallId);
      if (part?.type !== "tool") throw new Error("提问缺少对应的工具调用");
      part.tool.question = { callId: event.callId, title: event.title, question: event.question, options: event.options, fields: event.fields };
      return;
    }
    if (event.type === "tool") {
      const part = parts.find((part): part is Extract<AgentMessagePart, { type: "tool" }> => part.type === "tool" && part.id === event.blockId);
      if (part) Object.assign(part.tool, event.tool);
      else {
        finishThinking();
        parts.push({ id: event.blockId, type: "tool", tool: event.tool });
      }
      return;
    }
    const existing = parts.find((part): part is Exclude<AgentMessagePart, { type: "tool" }> => part.type !== "tool" && part.id === event.blockId);
    const part = existing ?? reactive<Exclude<AgentMessagePart, { type: "tool" }>>({ id: event.blockId, type: event.type, content: "" });
    if (!existing) parts.push(part);
    if (part.type === "thinking" && !event.done && thinkingPart !== part) {
      finishThinking();
      thinkingPart = part;
      thinkingStartedAt = performance.now();
      thinkingDuration = part.duration ?? 0;
      part.streaming = true;
    }
    if (part.type === "text") finishThinking();
    pendingContent.set(part, event.content ?? (pendingContent.get(part) ?? part.content) + (event.delta ?? ""));
    flushContent();
    if (event.done) {
      flushContent.flush();
      if (part.type === "thinking" && thinkingPart === part) finishThinking();
    }
  }

  function finish() {
    flushContent.flush();
    flushContent.cancel();
    finishThinking();
    reply.content = parts.filter(part => part.type === "text").map(part => part.content).join("\n\n");
    reply.streaming = false;
    for (const part of parts) {
      if (part.type === "tool" && part.tool.status === "running") part.tool.status = "interrupted";
      if (part.type === "thinking") part.streaming = false;
    }
  }

  return { receive, finish };
}

// 父会话请求和转发的子会话事件共用消息归并，切换界面不改变正在接收的回复。
export function createConversationStream(messages: Ref<AgentMessage[]>) {
  let reply: AgentMessage | undefined;
  let stream: ReturnType<typeof createReplyStream> | undefined;

  function finish() {
    stream?.finish();
    if (reply && !reply.content.trim() && !reply.parts?.some(part => part.type === "tool" || part.content.trim()) && !reply.error) {
      messages.value = messages.value.filter(message => message !== reply);
    }
    stream = undefined;
    reply = undefined;
  }

  function begin(message: AgentMessage) {
    finish();
    reply = message;
    stream = createReplyStream(message);
  }

  function ensureReply(userId?: string) {
    if (reply && userId && reply.replyTo && reply.replyTo !== userId) finish();
    if (!reply) {
      const taskMessage = messages.value.findLast(message => message.agentMessage?.startsTurn
        ? !userId || message.id === userId
        : message.role === "user" && (!userId || message.entryId === userId));
      let last = messages.value.findLast(message => message.role === "assistant" && message.streaming);
      if (last && userId && last.replyTo !== userId) {
        begin(last);
        finish();
        last = undefined;
      }
      const message = last ?? reactive<AgentMessage>({ id: crypto.randomUUID(), role: "assistant", content: "", parts: [], streaming: true,
        replyTo: userId ?? (taskMessage?.agentMessage ? taskMessage.id : taskMessage?.entryId) });
      if (!last) messages.value.push(message);
      begin(message);
    }
    if (userId) reply!.replyTo = userId;
    return stream!;
  }

  function receive(event: AgentEvent) {
    if (event.type === "retry" && event.replyTo && reply?.replyTo !== event.replyTo) {
      const previous = messages.value.findLast(message => message.role === "assistant" && message.replyTo === event.replyTo && !message.report && !message.agentMessage);
      if (previous) createReplyStream(previous).receive(event);
    } else if (event.type === "agentMessage" && event.startsTurn) {
      ensureReply(event.id);
    } else if (event.type === "userMessage") {
      const existing = messages.value.find(message => message.role === "user" && message.entryId === event.id);
      if (existing) {
        existing.entryId = event.id;
        existing.content = event.content ?? existing.content;
        existing.attachments = event.attachments ?? existing.attachments;
        existing.error = undefined;
        existing.mentions = event.mentions;
      } else messages.value.push({ id: event.id, entryId: event.id, role: "user", content: event.content ?? "", attachments: event.attachments, mentions: event.mentions });
      ensureReply(event.id);
    } else if (["text", "thinking", "tool", "question", "retry"].includes(event.type)) {
      ensureReply().receive(event as Extract<AgentEvent, { type: "text" | "thinking" | "tool" | "question" | "retry" }>);
    } else if (event.type === "error") {
      ensureReply();
      reply!.error = event.message;
      finish();
    } else if (event.type === "done") finish();
  }

  return { begin, receive, finish };
}
