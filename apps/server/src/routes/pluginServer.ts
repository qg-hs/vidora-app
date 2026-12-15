import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import type { PluginSink } from "@/utils/pluginServer/types";
import { toHttpRequest } from "@/http/request";

export const pluginServer = new Hono();

pluginServer.use("/message", bodyLimit({
  maxSize: 12 * 1024 * 1024,
  onError: c => c.json(error("请求体不能超过 12 MB", null, 413), 413),
}));

pluginServer.post("/connect", c => {
  const req = toHttpRequest(c);
  c.header("Cache-Control", "no-store");
  return c.json(success(u.pluginServer.createConnection(req)));
});

pluginServer.get("/events", async c => {
  const parsed = z.object({ connectionId: z.uuid() }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const req = toHttpRequest(c);
  // ACT: 先完成鉴权并写入 ready，确保失败时仍返回 JSON 状态码而不是已建立的空事件流。
  let writer: ((chunk: string) => void) | undefined;
  const pending: string[] = [];
  let destroyed = false;
  const sink: PluginSink = {
    get destroyed() { return destroyed; },
    get writableLength() { return 0; },
    write(chunk) {
      if (destroyed) return;
      if (writer) writer(chunk);
      else pending.push(chunk);
    },
  };
  const close = await u.pluginServer.connectEvents(req, sink, parsed.data.connectionId);
  c.header("Cache-Control", "no-store, no-transform");
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async s => {
    writer = chunk => { void s.write(chunk).catch(() => { destroyed = true; close(); }); };
    for (const chunk of pending.splice(0)) writer(chunk);
    s.onAbort(() => { destroyed = true; close(); });
    while (!s.aborted && !destroyed) await s.sleep(1000);
    destroyed = true;
    close();
  });
});

pluginServer.post("/message", async c => {
  const parsed = z.object({
    connectionId: z.uuid(),
    message: u.pluginServer.messageSchema,
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  await u.pluginServer.handleMessage(toHttpRequest(c), parsed.data.connectionId, parsed.data.message);
  return c.json(success());
});
