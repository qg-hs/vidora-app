import { canvasOperations } from "@vidora/tool-canvas/runtime";
import { pluginDevelopmentSchema } from "@/lib/pluginDevelopment";
import type { CanvasInfo, CanvasContext } from "@vidora/tools-scaffold/runtime";
import { asrRequestSchema } from "@vidora/tools-scaffold/runtime";
import type { AgentEvent, AgentSessionStatus, CanvasClaimResult, CanvasReceiptStatus } from "@/agent/runtime/types";

type CanvasResult = { result?: unknown; error?: string; cancelled?: boolean; unavailable?: boolean };
type CanvasOutcome = Exclude<CanvasReceiptStatus, "duplicate">;
type PendingCall = {
  cwd: string; event: Extract<AgentEvent, { type: "canvasCall" }>; canvasId: string;
  recoverable: boolean; owner?: string; deadline?: number;
  armTimeout(ms: number): void; expire(): void; finish(response: CanvasResult, outcome?: CanvasOutcome): void;
};

// ACT: 回传仅在当前 Server 进程存活期间有效；多进程部署需共享请求通道。
const pendingCalls = new Map<string, PendingCall>();
const canvasBindings = new WeakMap<CanvasInfo, { id: string; recoverable: boolean; queue: Promise<void> }>();
const recentReceipts = new Map<string, { cwd: string; owner: string; outcome: CanvasOutcome; purgeAt: number }>();
const claimWaitMs = 120000;
const executionTimeoutMs = (name: string) => name === "developPlugin" ? 360000 : 120000;

function rememberReceipt(callId: string, { cwd, owner }: PendingCall, outcome: CanvasOutcome) {
  if (!owner) return;
  const now = performance.now();
  // ACT: 只保存回执状态，不保留操作结果；超出窗口的旧调用仍不允许重新执行。
  if (recentReceipts.size >= 1024) {
    for (const [id, receipt] of recentReceipts) if (receipt.purgeAt <= now) recentReceipts.delete(id);
    if (recentReceipts.size >= 1024) recentReceipts.delete(recentReceipts.keys().next().value!);
  }
  recentReceipts.set(callId, { cwd, owner, outcome, purgeAt: now + 300000 });
}

export function createCanvasContext(cwd: string, canvas: CanvasInfo, send: (event: Extract<AgentEvent, { type: "canvasCall" }>) => void, onCancel: (reason: Error) => void, recoverable = false) {
  const binding = canvasBindings.get(canvas) ?? { id: canvas.id, recoverable, queue: Promise.resolve() };
  const activeCalls = new Set<string>();
  let disposed = false;
  const context: CanvasContext = {
    ...canvas,
    get id() { return binding.id; },
    async call(request, signal) {
      signal?.throwIfAborted();
      // 父子会话共用一个前端执行通道，轮到当前调用才派发和开始计时。
      const pending = binding.queue.then(() => {
        if (disposed) throw new Error("画布调用所属对话已结束");
        signal?.throwIfAborted();
        const schema = request.name === "developPlugin" ? pluginDevelopmentSchema
          : request.name === "transcribeAudio" ? asrRequestSchema : canvasOperations.find(item => item.name === request.name)?.parameters;
        if (!schema) throw new Error("画布操作不存在");
        const args = schema.parse(request.args);
        const callId = crypto.randomUUID();
        const event = { type: "canvasCall" as const, callId, name: request.name, args, canvasId: binding.recoverable ? binding.id : undefined };
        return new Promise((resolve, reject) => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const finish = ({ result, error, cancelled, unavailable }: CanvasResult, outcome: CanvasOutcome = "closed") => {
            const pending = pendingCalls.get(callId);
            if (!pending) return;
            pendingCalls.delete(callId);
            rememberReceipt(callId, pending, outcome);
            activeCalls.delete(callId);
            clearTimeout(timer);
            signal?.removeEventListener("abort", abort);
            if (error === undefined && !cancelled && !unavailable) {
              if (["addCanvas", "switchCanvas", "renameCanvas"].includes(request.name)
                && result && typeof result === "object" && "id" in result && typeof result.id === "string") binding.id = result.id;
              resolve(result);
              return;
            }
            const reason = new Error(error || (cancelled ? "画布调用已取消" : unavailable ? "画布不可用" : "画布调用失败"));
            reject(reason);
            if (cancelled || unavailable) {
              disposed = true;
              onCancel(reason);
            }
          };
          const abort = () => finish({ error: signal?.reason instanceof Error ? signal.reason.message : "画布调用已取消" });
          const expire = () => {
            const claimed = pendingCalls.get(callId)?.owner;
            finish({ error: claimed ? "画布结果回传超时，操作状态未知；请先核对画布或生成任务，不要直接重试" : "画布调用超时，请确认画布仍然打开", unavailable: true }, "expired");
          };
          const pending: PendingCall = {
            cwd, event, canvasId: binding.id, recoverable: binding.recoverable, finish, expire,
            armTimeout(ms) {
              clearTimeout(timer);
              pending.deadline = performance.now() + ms;
              timer = setTimeout(expire, ms);
            },
          };
          pendingCalls.set(callId, pending);
          if (pending.recoverable) pending.armTimeout(claimWaitMs);
          else if (request.name !== "transcribeAudio") pending.armTimeout(executionTimeoutMs(request.name));
          activeCalls.add(callId);
          signal?.addEventListener("abort", abort, { once: true });
          try { send(event); }
          catch (error) { finish({ error: (error instanceof Error ? error.message : "") || "发送画布调用失败", unavailable: true }); }
        });
      });
      // 调用方可立即退出等待，但不能提前放行队尾，绕过正在执行的画布操作。
      binding.queue = pending.then(() => {}, () => {});
      if (!signal) return pending;
      const aborted = Promise.withResolvers<never>();
      const abort = () => aborted.reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      try { return await Promise.race([pending, aborted.promise]); }
      finally { signal.removeEventListener("abort", abort); }
    },
  };
  canvasBindings.set(context, binding);
  return {
    context,
    dispose() {
      disposed = true;
      for (const callId of activeCalls) pendingCalls.get(callId)?.finish({ error: "画布调用所属对话已结束" });
    },
  };
}

export function getCanvasRunStatus(cwd: string, ids: Set<string>, owner?: string): Pick<AgentSessionStatus, "canvasCalls" | "waitingCanvasReceipt"> {
  const canvasCalls: NonNullable<AgentSessionStatus["canvasCalls"]> = [];
  let waitingCanvasReceipt: true | undefined;
  for (const id of ids) {
    const pending = pendingCalls.get(id);
    if (!pending) ids.delete(id);
    if (!pending || pending.cwd !== cwd || !pending.recoverable) continue;
    if (pending.owner && pending.owner !== owner) waitingCanvasReceipt = true;
    else canvasCalls.push({ ...pending.event, canvasId: pending.canvasId });
  }
  return { canvasCalls, waitingCanvasReceipt };
}

export function hasPendingCanvasCall(callId: string) {
  return pendingCalls.has(callId);
}

export function claimCanvasCall(cwd: string, callId: string, canvasId: string, owner: string, renew = false): CanvasClaimResult {
  const pending = pendingCalls.get(callId);
  if (pending?.cwd !== cwd || !pending.recoverable || pending.canvasId !== canvasId || (pending.owner && pending.owner !== owner)) return { claimed: false };
  if (renew && (pending.owner !== owner || pending.event.name !== "transcribeAudio")) return { claimed: false };
  const deadline = pending.deadline;
  if (deadline === undefined || performance.now() >= deadline) { pending.expire(); return { claimed: false }; }
  // ACT: 已认领的画布写操作不转交给另一客户端；结果未知时等待回执或走现有超时，不重新执行。
  // 普通调用只有首次认领能启动执行期限；转写可由原执行端续期。
  if (!pending.owner || renew) pending.armTimeout(executionTimeoutMs(pending.event.name));
  pending.owner = owner;
  return { claimed: true, remainingMs: Math.max(0, Math.floor((pending.deadline ?? deadline) - performance.now())) };
}

export function finishCanvasCall(cwd: string, callId: string, response: CanvasResult, owner?: string): CanvasReceiptStatus {
  const pending = pendingCalls.get(callId);
  if (!pending) {
    const receipt = recentReceipts.get(callId);
    if (!receipt || receipt.cwd !== cwd || receipt.owner !== owner || receipt.purgeAt <= performance.now()) return "closed";
    return receipt.outcome === "accepted" ? "duplicate" : receipt.outcome;
  }
  if (pending.cwd !== cwd) throw Object.assign(new Error("画布调用不存在或已结束"), { status: 404 });
  if (pending.recoverable && (!pending.owner || pending.owner !== owner)) throw Object.assign(new Error("画布调用未被此客户端认领"), { status: 409 });
  if (pending.deadline !== undefined && performance.now() >= pending.deadline) { pending.expire(); return "expired"; }
  pending.finish(response, "accepted");
  return "accepted";
}
