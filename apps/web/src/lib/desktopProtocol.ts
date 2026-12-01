import axios from "axios";
import { t, translate } from "@vidora/i18n/vue";
import { ElMessage } from "element-plus";
import { invalidateNodeModels } from "@vidora/nodes-scaffold/nodeAi";
import type { PluginInstallRequest, PluginInstallType } from "@vidora/server/desktop";
import { confirmPluginInstall, pluginTypeLabels, withTerminalConfirm } from "./pluginInstallConfirmation";
import { isTauri } from "./apiUrl";

function isInstallType(value: unknown): value is PluginInstallRequest["type"] {
  return value === "tool" || value === "skill" || value === "provider" || value === "agent";
}

declare global {
  interface WindowEventMap {
    "vidora:install-plugin": CustomEvent<PluginInstallRequest>;
    "vidora:plugin-installed": CustomEvent<{ type: PluginInstallType; name: string }>;
  }
}

export function registerDesktopProtocol() {
  const pending = new Set<string>();
  let queue = Promise.resolve();
  let unlistenDeepLink: (() => void) | undefined;

  const handleInstall = (event: WindowEventMap["vidora:install-plugin"]) => {
    const request = event.detail;
    if (!request || !isInstallType(request.type) || typeof request.url !== "string" || typeof request.fileName !== "string") return;
    const key = `${request.type}:${request.url}`;
    if (pending.has(key)) return;
    if (pending.size >= 20) {
      ElMessage.warning("待确认的安装请求过多，请稍后重试");
      return;
    }
    pending.add(key);
    queue = queue.then(() => confirmInstall(request)).catch(error => {
      ElMessage.error(error instanceof Error ? error.message : "安装插件失败");
    }).finally(() => pending.delete(key));
  };
  window.addEventListener("vidora:install-plugin", handleInstall);

  if (isTauri()) {
    void (async () => {
      const { getCurrent, onOpenUrl } = await import("@tauri-apps/plugin-deep-link");
      const open = (urls: string[] | null | undefined) => {
        for (const value of urls ?? []) {
          try {
            const request = parseInstallUrl(value);
            window.dispatchEvent(new CustomEvent("vidora:install-plugin", { detail: request }));
          } catch (error) {
            ElMessage.error(error instanceof Error ? error.message : "安装链接无效");
          }
        }
      };
      unlistenDeepLink = await onOpenUrl(open);
      open(await getCurrent());
    })().catch(error => console.error("注册 Vidora 深链失败：", error));
  }

  async function confirmInstall(request: PluginInstallRequest) {
    const url = new URL(request.url);
    const confirmed = await confirmPluginInstall({ name: request.fileName, type: request.type, source: url.origin + url.pathname });
    if (!confirmed) return;

    const loading = ElMessage({ message: "正在安装插件…", duration: 0 });
    try {
      const response = await withTerminalConfirm(allowTerminal => axios.post("/api/plugins/install", { type: request.type, url: request.url, allowTerminal }, {
        headers: { "x-vidora-workspace": "1" },
        timeout: 60000,
      }));
      if (!response) return;
      const { data } = response;
      if (data?.code !== 200) throw new Error(typeof data?.message === "string" && data.message.trim() ? data.message : "安装接口返回的响应无效，无法确认安装结果。请先检查插件列表，若未安装，请重启或更新维景后重试。");
      if (typeof data.data?.name !== "string" || !data.data.name.trim()) throw new Error("安装接口未返回有效的插件名称，请先检查插件列表，确认插件是否已安装。");
      if (request.type === "provider") invalidateNodeModels("media");
      window.dispatchEvent(new CustomEvent("vidora:plugin-installed", { detail: { type: request.type, name: data.data.name } }));
      ElMessage({ type: "success", message: `${pluginTypeLabels[request.type]}已安装` });
    } catch (error) {
      let message = error instanceof Error ? error.message : translate("安装失败，请稍后重试");
      if (axios.isAxiosError(error)) {
        const response = error.response;
        const data = response?.data;
        if (typeof data?.message === "string" && data.message.trim()) {
          message = data.message;
          if (Array.isArray(data.data) && data.data.every((item: unknown) => typeof item === "string")) message += `：${data.data.join("；")}`;
        } else if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
          message = translate("安装请求等待超时，请先查看插件是否已安装，再重试");
        } else if (!response) {
          message = translate("无法连接维景本机服务，请确认应用已正常运行后重试。");
        } else {
          message = t`安装接口返回异常（HTTP ${response.status}），请重启或更新维景后重试。`;
        }
      }
      ElMessage({ type: "error", message: `${pluginTypeLabels[request.type]}“${request.fileName}”安装失败：${message}`, duration: 10000, showClose: true });
    } finally {
      loading.close();
    }
  }
  return () => {
    window.removeEventListener("vidora:install-plugin", handleInstall);
    unlistenDeepLink?.();
  };
}

function parseInstallUrl(value: string): PluginInstallRequest {
  if (value.length > 8192) throw new Error("安装链接不能超过 8192 个字符");
  const link = new URL(value);
  if (link.protocol !== "vidora:" || link.hostname !== "install" || !["", "/"].includes(link.pathname)) {
    throw new Error("安装链接格式不正确，应为：vidora://install?type=tool&url=编码后的下载地址。");
  }
  const type = link.searchParams.get("type");
  if (!isInstallType(type)) throw new Error("安装链接的 type 参数无效");
  const rawUrl = link.searchParams.get("url");
  if (!rawUrl) throw new Error("安装链接缺少 url 参数");
  const address = new URL(rawUrl);
  if (!["http:", "https:"].includes(address.protocol) || address.username || address.password || address.hash) {
    throw new Error("插件下载地址必须是 HTTP / HTTPS 文件直链，不能包含账号密码或 # 片段");
  }
  const fileName = decodeURIComponent(address.pathname.split("/").at(-1) ?? "");
  if (!fileName) throw new Error("插件下载地址缺少文件名");
  return { type, url: address.href, fileName };
}
