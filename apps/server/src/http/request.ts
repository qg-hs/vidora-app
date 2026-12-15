import type { Context } from "hono";
import type { HttpRequest } from "@/lib/httpRequest";
import { getConnInfo } from "hono/bun";

// 将 Hono 上下文适配成共享业务逻辑使用的最小请求接口。
export function toHttpRequest(c: Context): HttpRequest {
  const url = new URL(c.req.url);
  let remoteAddress = "127.0.0.1";
  try { remoteAddress = getConnInfo(c).remote.address ?? remoteAddress; } catch { /* 非 Bun 适配器保持回环地址 */ }
  return {
    get: (name: string) => c.req.header(name),
    protocol: url.protocol.slice(0, -1),
    hostname: url.hostname,
    query: c.req.query(),
    headers: Object.fromEntries(c.req.raw.headers),
    socket: { remoteAddress },
  };
}
