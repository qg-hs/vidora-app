import { randomUUID } from "node:crypto";

type OperationStatus = "pending" | "succeeded" | "failed";
type OperationJob = {
  id: string;
  name: string;
  status: OperationStatus;
  createdAt: number;
  updatedAt: number;
  result?: unknown;
  error?: string;
  controller: AbortController;
};

const jobs = new Map<string, OperationJob>();
const operationTimeoutMs = 10 * 60_000;
const operationTtlMs = 30 * 60_000;
const maxRetainedJobs = 100;

function unref(timer: ReturnType<typeof setTimeout>) {
  (timer as { unref?: () => void }).unref?.();
}

// ACT: 后台任务只保存在当前进程；完成后保留一段时间供 Agent 查询，不持久化。
export function startOperation(name: string, run: (signal: AbortSignal) => Promise<unknown>) {
  const id = randomUUID();
  const controller = new AbortController();
  const now = Date.now();
  const job: OperationJob = { id, name, status: "pending", createdAt: now, updatedAt: now, controller };
  jobs.set(id, job);
  const timeout = setTimeout(() => controller.abort(new Error("后台操作超时")), operationTimeoutMs);
  unref(timeout);
  void Promise.resolve()
    .then(() => run(controller.signal))
    .then(result => {
      job.status = "succeeded";
      job.result = result;
    })
    .catch(error => {
      job.status = "failed";
      job.error = error instanceof Error ? error.message : String(error);
    })
    .finally(() => {
      clearTimeout(timeout);
      job.updatedAt = Date.now();
      if (jobs.size > maxRetainedJobs) {
        for (const [key, value] of jobs) {
          if (value.status === "pending") continue;
          jobs.delete(key);
          if (jobs.size <= maxRetainedJobs) break;
        }
      }
      const cleanup = setTimeout(() => jobs.delete(id), operationTtlMs);
      unref(cleanup);
    });
  return { jobId: id, name, status: "pending" as const };
}

export function getOperation(jobId: string) {
  const job = jobs.get(jobId);
  if (!job) throw new Error("后台任务不存在或已过期");
  return {
    jobId: job.id,
    name: job.name,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    ...(job.result !== undefined ? { result: job.result } : {}),
    ...(job.error ? { error: job.error } : {}),
  };
}
