import axios from "axios";
import { apiHeaders, getApiBase, isTauri } from "./apiUrl";
import { actualPlatform } from "./platform";
import { toValue, type MaybeRefOrGetter } from "vue";
import { useWorkspaceStore } from "@/stores/workspace";
import { registerApiLanguage } from "@/lib/i18n";
import { notifyWorkspaceFilesChanged } from "@vidora/nodes-scaffold/workspaceFiles";

type WorkspaceEntry = { name: string; path: string; type: "file" | "directory" };
export type TextSnapshot = { text: string; revision: string; encoding: "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" };
const client = axios.create({ baseURL: "/api/workspaces/files" });
client.interceptors.request.use(config => {
  const base = config.baseURL ?? "/api/workspaces/files";
  config.baseURL = base.startsWith("http") ? base : `${getApiBase()}${base}`;
  Object.assign(config.headers, apiHeaders());
  return config;
});
registerApiLanguage(client);
const fileUrls = new Map<string, { directory: string; path: string; url: Promise<string>; users: number }>();
const fileBlobs = new Map<string, Blob>();
let videoPosterQueue = Promise.resolve();

export function getWorkspaceDownloadBlob(url: string) {
  return fileBlobs.get(url);
}

function cachePath(path: string) {
  return path.replaceAll("\\", "/").split("/").filter(part => part && part !== ".").join("/").toLowerCase();
}

function invalidateUrls(directory: string, path: string) {
  // ACT: 仅失效时保守合并路径写法；实际读取仍交服务端校验，区分大小写的文件最多多读一次。
  directory = cachePath(directory);
  path = cachePath(path);
  for (const [key, entry] of fileUrls) {
    const entryPath = cachePath(entry.path);
    if (cachePath(entry.directory) === directory && (entryPath === path || entryPath.startsWith(`${path}/`))) fileUrls.delete(key);
  }
}

export default function useWorkspaceFiles(directory?: MaybeRefOrGetter<string | undefined>) {
  const workspace = directory === undefined ? useWorkspaceStore() : undefined;
  function getDirectory() {
    const path = directory === undefined ? workspace?.project?.directory : toValue(directory);
    if (!path) throw new Error("请先选择工作目录");
    return path;
  }

  async function list(path = "", signal?: AbortSignal) {
    const { data } = await client.get<{ data: { directory: string; empty: boolean; entries: WorkspaceEntry[] } }>("/list", { params: { directory: getDirectory(), path }, signal });
    return data.data;
  }

  async function read(path: string) {
    const { data } = await client.get<ArrayBuffer>("/read", { params: { directory: getDirectory(), path }, responseType: "arraybuffer" });
    return data;
  }

  function readVideoPoster(path: string, signal?: AbortSignal) {
    const directory = getDirectory();
    // ACT: 大画布首次显示时，最多用一个请求槽取封面，不挤占播放和保存请求。
    const request = videoPosterQueue.then(async () => {
      signal?.throwIfAborted();
      const { data, status } = await client.get<Blob>("/videoPoster", {
        params: { directory, path }, responseType: "blob", signal, timeout: 25_000,
      });
      return status === 200 && data.type === "image/jpeg" ? data : undefined;
    });
    videoPosterQueue = request.then(() => {}, () => {});
    return request;
  }

  async function importImage(url: string) {
    const directory = getDirectory();
    const { data } = await client.post<{ data: { path: string; mimeType: string } }>("/importImage", { directory, url });
    notifyWorkspaceFilesChanged({ directory, paths: [data.data.path] });
    return data.data;
  }

  async function cloneProject(project: { url: string; name: string }, signal?: AbortSignal) {
    const { data } = await client.post<{ data: { directory: string } }>("/clone", { directory: getDirectory(), ...project }, { baseURL: "/api/workspaces", signal });
    return data.data;
  }

  async function exportZip(signal?: AbortSignal) {
    const { data } = await client.get<Blob>("/export", { params: { directory: getDirectory() }, responseType: "blob", signal });
    return data;
  }

  function acquireUrl(path: string, mimeType?: string) {
    const directory = getDirectory();
    const key = JSON.stringify([directory, path, mimeType]);
    let entry = fileUrls.get(key);
    if (!entry) {
      const url = client.get<Blob>("/read", { params: { directory, path }, responseType: "blob" })
        .then(({ data }) => {
          const blob = mimeType ? new Blob([data], { type: mimeType }) : data;
          const link = URL.createObjectURL(blob);
          fileBlobs.set(link, blob);
          return link;
        });
      entry = { directory, path, url, users: 0 };
      fileUrls.set(key, entry);
      const current = entry;
      void url.catch(() => { if (fileUrls.get(key) === current) fileUrls.delete(key); });
    }
    const current = entry;
    current.users++;
    let released = false;
    return {
      url: current.url,
      release() {
        if (released) return;
        released = true;
        if (--current.users) return;
        if (fileUrls.get(key) === current) fileUrls.delete(key);
        // 等待中的读取也要在最后一个使用者离开后释放，不撤销其他节点仍使用的 URL。
        void current.url.then(url => {
          fileBlobs.delete(url);
          URL.revokeObjectURL(url);
        }, () => {});
      },
    };
  }

  async function readText(path: string, maxBytes?: number, signal?: AbortSignal) {
    if (maxBytes !== undefined && (!Number.isSafeInteger(maxBytes) || maxBytes < 1)) throw new Error("读取字节数必须为正整数");
    try {
      const { data } = await client.get<string>("/read", {
        params: { directory: getDirectory(), path }, responseType: "text", transformResponse: [], signal,
        headers: maxBytes === undefined ? undefined : { Range: `bytes=0-${maxBytes - 1}` },
      });
      return data;
    } catch (error) {
      if (maxBytes !== undefined && axios.isAxiosError(error) && error.response?.status === 416 && error.response.headers["content-range"] === "bytes */0") return "";
      throw error;
    }
  }

  async function readJson<T = unknown>(path: string, signal?: AbortSignal): Promise<T> {
    const text = await readText(path, undefined, signal);
    signal?.throwIfAborted();
    return JSON.parse(text);
  }

  async function readTextSnapshot(path: string, options?: { maxBytes?: number; signal?: AbortSignal }): Promise<TextSnapshot> {
    if (options?.maxBytes !== undefined && (!Number.isSafeInteger(options.maxBytes) || options.maxBytes < 1)) throw new Error("读取字节数必须为正整数");
    const { data } = await client.get<{ data: TextSnapshot }>("/read", {
      params: { directory: getDirectory(), path, snapshot: true, maxBytes: options?.maxBytes }, signal: options?.signal,
    });
    return data.data;
  }

  async function writeTextSnapshot(path: string, text: string, snapshot?: Pick<TextSnapshot, "revision" | "encoding">) {
    const directory = getDirectory();
    const { data } = await client.put<{ data: { revision: string } }>("/write", text, {
      params: { directory, path, expectedRevision: snapshot?.revision, encoding: snapshot?.encoding, returnRevision: true },
      headers: { "Content-Type": "application/octet-stream" },
    });
    invalidateUrls(directory, path);
    return data.data.revision;
  }

  async function write(path: string, content: string | Blob | ArrayBuffer, exclusive = false, signal?: AbortSignal) {
    const directory = getDirectory();
    await client.put("/write", content, { params: { directory, path, exclusive }, signal, headers: { "Content-Type": "application/octet-stream" } });
    invalidateUrls(directory, path);
    // 已存在画布的自动保存不改变目录；节点结构变更由画布单独通知。
    if (exclusive || cachePath(path).startsWith("assets/")) notifyWorkspaceFilesChanged({ directory, paths: [path] });
  }

  function writeJson(path: string, data: unknown, exclusive = false) {
    return write(path, `${JSON.stringify(data, null, 2)}\n`, exclusive);
  }

  async function rename(path: string, target: string) {
    const directory = getDirectory();
    await client.post("/rename", { directory, path, target });
    invalidateUrls(directory, path);
    invalidateUrls(directory, target);
    notifyWorkspaceFilesChanged({ directory, paths: [path, target] });
  }

  async function copy(path: string, target: string) {
    const directory = getDirectory();
    await client.post("/copy", { directory, path, target });
    invalidateUrls(directory, target);
    notifyWorkspaceFilesChanged({ directory, paths: [target] });
  }

  async function reveal(path: string) {
    const directory = getDirectory();
    if (isTauri()) {
      const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
      await revealItemInDir(path ? `${directory}/${path}` : directory);
      return;
    }
    await client.post("/reveal", { directory, path });
  }

  async function remove(path: string, recursive = false) {
    const directory = getDirectory();
    await client.delete("/remove", { data: { directory, path, recursive } });
    invalidateUrls(directory, path);
    notifyWorkspaceFilesChanged({ directory, paths: [path] });
  }

  async function mkdir(path: string) {
    const directory = getDirectory();
    await client.post("/mkdir", { directory, path });
    notifyWorkspaceFilesChanged({ directory, paths: [path] });
  }

  // ACT: 当前目录逐次读取；跨 await 或防抖的操作传入目录字符串，固定本次目标。
  return { list, read, readVideoPoster, importImage, cloneProject, exportZip, acquireUrl, readText, readJson, readTextSnapshot, writeTextSnapshot, write, writeJson, rename, copy, reveal, remove, mkdir };
}
