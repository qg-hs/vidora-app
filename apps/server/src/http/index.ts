import { resolve } from "node:path";

const projectDir = resolve(import.meta.dirname, "../../../..");
process.env.VIDORA_DATA_DIR ??= resolve(projectDir, "vidoraData");

const { setRuntimeHost } = await import("../lib/platform");
setRuntimeHost("desktop");
const { app } = await import("./app");
const port = Number(process.env.VIDORA_HONO_PORT || 3100);
const hostname = "127.0.0.1";

const server = Bun.serve({
  port,
  hostname,
  fetch: app.fetch,
});

console.log(`[Hono] http://${hostname}:${server.port}`);
