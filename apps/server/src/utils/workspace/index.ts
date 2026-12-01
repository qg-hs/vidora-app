import type { HttpRequest as Request } from "@/lib/httpRequest";
import { lstat, mkdir, realpath, stat } from "@vidora/file";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import conf from "@/utils/conf";

export function isLocalHostRequest(req: Request) {
  const localAddress = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") && req.get("x-vidora-local-client") !== "0";
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(req.hostname);
  return localAddress && localHost;
}

export async function getWorkspaceRoot(_req: Request) {
  const parent = await realpath(dirname(conf.path));
  const path = resolve(parent, "workspaces");
  try { await mkdir(path, { mode: 0o700 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  const info = await lstat(path);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Object.assign(new Error("工作区目录必须是普通目录"), { status: 403 });
  return realpath(path);
}

function isDesktopTokenRequest(req: Request) {
  const expected = process.env.VIDORA_DESKTOP_TOKEN;
  if (!expected) return false;
  const origin = req.get("origin");
  const allowedOrigin = origin === "tauri://localhost"
    || origin === "http://tauri.localhost"
    || origin === "https://tauri.localhost"
    || /^http:\/\/(?:localhost|127\.0\.0\.1):5173$/.test(origin ?? "");
  if (!allowedOrigin) return false;
  const queryToken = typeof req.query.token === "string" ? req.query.token : undefined;
  return req.get("authorization") === `Bearer ${expected}` || queryToken === expected;
}

export function isLocalWorkspaceRequest(req: Request) {
  const origin = req.get("origin");
  const localOrigin = `${req.protocol}://${req.get("host")}`;
  const sameOrigin = origin === undefined ? req.get("referer")?.startsWith(`${localOrigin}/`) : origin === localOrigin;
  return isLocalHostRequest(req) && (sameOrigin || isDesktopTokenRequest(req)) && req.get("x-vidora-workspace") === "1";
}

export async function resolveWorkspace(req: Request, path: string) {
  if (!isAbsolute(path)) throw Object.assign(new Error("工作目录必须是绝对路径"), { status: 400 });
  const directory = await realpath(path).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT" || err.code === "ENOTDIR") throw Object.assign(new Error("工作目录不存在，请重新选择文件夹"), { status: 404 });
    throw err;
  });
  if (!(await stat(directory)).isDirectory()) throw Object.assign(new Error("工作目录不是文件夹，请重新选择"), { status: 404 });
  // ACT: 本机同源网页与桌面端一样可以选择任意绝对目录；远程请求仍限制在服务器工作区。
  if (isLocalWorkspaceRequest(req)) return directory;

  const root = await getWorkspaceRoot(req);
  if (root) {
    const offset = relative(root, directory);
    if (offset !== ".." && !offset.startsWith(`..${sep}`) && !isAbsolute(offset)) return directory;
  }
  throw Object.assign(new Error("服务器部署只能使用服务器工作区"), { status: 403 });
}
