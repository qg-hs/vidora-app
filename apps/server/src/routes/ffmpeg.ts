import { Hono } from "hono";
import { stream, streamSSE } from "hono/streaming";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { translateError, validationOptions } from "@/lib/i18n";
import type { BrowserFfmpegRequest, FfmpegRemoteEvent } from "@vidora/ffmpeg";
import { toHttpRequest } from "@/http/request";

export const ffmpeg = new Hono();

ffmpeg.get("/status", async c => {
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.ffmpeg.getStatus()));
});

ffmpeg.get("/progress", c => {
  c.header("Cache-Control", "no-store");
  return c.json(success(u.ffmpeg.getProgress()));
});

ffmpeg.post("/cancel", c => c.json(success(u.ffmpeg.cancelDownload())));

ffmpeg.post("/download", async c => {
  const parsed = z.object({ source: z.string().min(1).max(40) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  return c.json(success(u.ffmpeg.startDownload(parsed.data.source as Parameters<typeof u.ffmpeg.startDownload>[0])));
});

ffmpeg.get("/events", c => streamSSE(c, async stream => {
  await stream.write(": connected\n\n");
  const unsubscribe = u.ffmpeg.onRequired(() => { void stream.writeSSE({ data: JSON.stringify({ type: "required" }) }); });
  stream.onAbort(unsubscribe);
  try {
    while (!stream.aborted) {
      await stream.sleep(20000);
      if (!stream.aborted) await stream.write(": keepalive\n\n");
    }
  } finally {
    unsubscribe();
  }
}));

const callSchema = z.object({
  method: z.string().min(1).max(64), args: z.array(z.json()).max(128),
  undefinedArgs: z.array(z.number().int().min(0).max(127)).max(128).optional(),
}).strict();
const executeSchema = z.object({
  requestId: z.uuid(),
  directory: z.string().min(1).max(4096),
  options: z.object({
    source: z.string().min(1).max(4096).optional(),
    cwd: z.string().min(1).max(4096).optional(),
    niceness: z.number().int().min(-20).max(20).optional(),
    priority: z.number().int().min(-20).max(20).optional(),
    stdoutLines: z.number().int().nonnegative().optional(),
    timeout: z.number().nonnegative().optional(),
  }).strict(),
  calls: z.array(callSchema).max(2048),
  operation: callSchema,
});
// ACT: Bun 的静默 SSE 不保证触发断开事件；显式取消复用本接口和单进程会话状态。
const requests = new Map<string, { controller: AbortController; finished: Promise<void> }>();

ffmpeg.post("/execute", async c => {
  const parsed = executeSchema.safeParse(await c.req.json().catch(() => null), validationOptions());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const req = toHttpRequest(c);
  u.mcpControl.assertAppRequest(req);
  const input = parsed.data as BrowserFfmpegRequest;
  const cwd = await u.workspace.resolveWorkspace(req, input.directory);
  const requestKey = `${cwd}\0${input.requestId}`;
  if (input.operation.method === "cancel") {
    const active = requests.get(requestKey);
    active?.controller.abort();
    await active?.finished;
    return c.json(success());
  }
  const controller = new AbortController();
  const finished = Promise.withResolvers<void>();
  if (input.operation.method !== "prepare") {
    if (requests.has(requestKey)) throw Object.assign(new Error("FFmpeg 请求已在执行"), { status: 409 });
    requests.set(requestKey, { controller, finished: finished.promise });
  }
  let paths: Awaited<ReturnType<typeof u.ffmpeg.prepareWorkspaceFfmpeg>>;
  try {
    paths = await u.ffmpeg.prepareWorkspaceFfmpeg(controller.signal);
  } catch (cause) {
    if (requests.get(requestKey)?.controller === controller) requests.delete(requestKey);
    finished.resolve();
    throw cause;
  }
  if (input.operation.method === "prepare") {
    finished.resolve();
    return c.json(success());
  }
  return stream(c, async s => {
    let writeChain: Promise<unknown> = Promise.resolve();
    const write = (chunk: string) => {
      writeChain = writeChain.then(() => s.write(chunk)).catch(() => controller.abort());
    };
    const send = (raw: FfmpegRemoteEvent) => {
      let event = raw;
      const failure = event.event === "error" ? event.args[0] as { message?: unknown; i18nMessage?: unknown } | undefined : undefined;
      if (failure && typeof failure.message === "string") {
        const { i18nMessage, ...details } = failure;
        event = { ...event, args: [{ ...details, message: translateError(failure) }, ...event.args.slice(1)] };
      }
      write(`data: ${JSON.stringify(event)}\n\n`);
    };
    s.onAbort(() => controller.abort());
    const heartbeat = setInterval(() => {
      write(": keepalive\n\n");
    }, 1000);
    try {
      await u.ffmpeg.executeWorkspaceFfmpeg(cwd, input, send, controller.signal, paths);
      await writeChain;
    } catch (cause) {
      send({ event: "error", args: [{
        name: cause instanceof Error ? cause.name : "Error",
        message: translateError(cause),
        ...(cause && typeof cause === "object" && "code" in cause ? { code: cause.code } : {}),
      }] });
      await writeChain;
    } finally {
      clearInterval(heartbeat);
      if (requests.get(requestKey)?.controller === controller) requests.delete(requestKey);
      finished.resolve();
    }
  });
});
