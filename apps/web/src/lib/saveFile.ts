import axios from "axios";
import { ElMessage } from "element-plus";
import { isTauri } from "./apiUrl";
import { getWorkspaceDownloadBlob } from "./workspaceFiles";

export default async function saveFile(content: Blob | (() => Promise<Blob>), fileName: string): Promise<boolean> {
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { invoke } = await import("@tauri-apps/api/core");
    const path = await save({ defaultPath: fileName });
    if (!path) return false;
    const blob = typeof content === "function" ? await content() : content;
    await invoke("save_file", { path, contents: Array.from(new Uint8Array(await blob.arrayBuffer())) });
    return true;
  }
  const blob = typeof content === "function" ? await content() : content;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

async function saveDownload(url: URL, fileName: string) {
  if (url.protocol !== "blob:") {
    return saveFile(() => axios.get<Blob>(url.href, { responseType: "blob" }).then(({ data }) => data), fileName);
  }
  // ACT: 复用已加载的工作区原文件，不对 blob: 发送 API 请求。先持有 Blob，避免另存为期间预览回收链接。
  const blob = getWorkspaceDownloadBlob(url.href) ?? await fetch(url.href).then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  }).catch(cause => { throw new Error("无法读取当前预览，请重新打开素材后再下载", { cause }); });
  return saveFile(blob, fileName);
}

export function registerDownloads() {
  const pending = new WeakSet<HTMLAnchorElement>();
  function handleDownload(event: MouseEvent) {
    const link = event.composedPath().find(element => element instanceof HTMLAnchorElement && element.hasAttribute("download")) as HTMLAnchorElement | undefined;
    if (!link?.href || event.button !== 0) return;
    const url = new URL(link.href);
    if (url.origin !== window.location.origin || !["blob:", "http:", "https:"].includes(url.protocol)) return;
    event.preventDefault();
    if (pending.has(link) || link.getAttribute("aria-disabled") === "true") return;
    pending.add(link);
    link.dispatchEvent(new CustomEvent("downloadstate", { detail: true }));
    // ACT: 捕获同源下载以兼容已安装节点。
    void saveDownload(url, link.download || "download").catch(error => {
      ElMessage.error(axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "保存文件失败");
    }).finally(() => {
      pending.delete(link);
      link.dispatchEvent(new CustomEvent("downloadstate", { detail: false }));
    });
  }
  if (isTauri()) document.addEventListener("click", handleDownload, true);
  return () => document.removeEventListener("click", handleDownload, true);
}
