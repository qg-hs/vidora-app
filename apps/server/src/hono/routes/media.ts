import { Hono } from "hono";
import { z } from "zod";
import u from "@/utils";
import { error } from "@/lib/responseFormat";

export const media = new Hono();

media.post("/preview", async c => {
  const parsed = z.enum(["video", "image", "audio"]).safeParse(c.req.query("kind"));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const bytes = Buffer.from(await c.req.arrayBuffer());
  if (!bytes.length || bytes.length > 100 * 1024 * 1024) return c.json(error("预览媒体须为不超过 100 MB 的非空二进制文件", null, 400), 400);
  const preview = await u.mediaPreview.createPreview(bytes, parsed.data, c.req.raw.signal);
  return c.body(preview.data, 200, { "Content-Type": preview.mimeType, "Cache-Control": "no-store" });
});
