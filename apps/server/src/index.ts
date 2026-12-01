import { resolve } from "node:path";
import { initializeServer } from "./app";
import config from "../../../app.config";

const startTime = Date.now();
if (process.env.VIDORA_DESKTOP === "1") {
  const { setRuntimeHost } = await import("./lib/platform");
  setRuntimeHost("desktop");
}
const requestedPort = Number(process.env.VIDORA_SERVER_PORT || 3000);
// ACT: 桌面 sidecar 用 0 让系统分配回环端口，再把实际端口交给 Tauri。
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) throw new Error("VIDORA_SERVER_PORT 必须是 0–65535 之间的整数");
// 源码位于 apps/server/src，生产构建位于 build/server，均从文件位置定位根目录。
const fromSource = import.meta.path.endsWith(".ts");
const appDirectory = resolve(import.meta.dirname, fromSource ? "../../.." : "../..");
const dataDirectory = process.env.VIDORA_DATA_DIR ?? resolve(appDirectory, "vidoraData");
await initializeServer({
  webRoot: resolve(appDirectory, "build/web"),
  dataDirectory,
  toolsRoot: resolve(appDirectory, "build/tools"),
  pluginMetadataRoot: resolve(appDirectory, "build/pluginMetadata"),
  // ACT: 暂不安装内置团队，随团队打包一同恢复。
  // agentsRoot: resolve(appDirectory, "build/agents"),
  skillsRoot: resolve(appDirectory, fromSource ? "packages/skills" : "build/skills"),
});

const host = process.env.VIDORA_SERVER_HOST ?? "127.0.0.1";
if (host !== "127.0.0.1" && host !== "0.0.0.0") throw new Error("VIDORA_SERVER_HOST 仅支持 127.0.0.1 或 0.0.0.0");

const { app: honoApp } = await import("./hono/app");
const server = Bun.serve({
  port: requestedPort,
  hostname: host,
  idleTimeout: 0,
  fetch: honoApp.fetch,
});
const realPort = server.port;

const { initializeMcpRuntime } = await import("./utils/mcp/runtime");
await initializeMcpRuntime(`http://127.0.0.1:${realPort}`, resolve(appDirectory, fromSource ? "packages/mcp/src/stdio.ts" : "build/mcp/stdio.js"));

if (process.env.VIDORA_DESKTOP === "1") {
  // stdout 只输出握手行；其他日志走 stderr，避免 Tauri 解析失败。
  process.stdout.write(`VIDORA_READY ${JSON.stringify({ port: realPort })}\n`);
  console.error(`[服务启动成功]: http://127.0.0.1:${realPort}`);
  console.error(`[启动耗时]: ${(Date.now() - startTime).toFixed(2)}ms`);
} else {
  console.log(`[服务启动成功]: http://localhost:${realPort}`);
  console.log(`[启动耗时]: ${(Date.now() - startTime).toFixed(2)}ms`);
}
