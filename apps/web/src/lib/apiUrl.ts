import axios from "axios";
import { invoke } from "@tauri-apps/api/core";

type DesktopConfig = {
  apiBase: string;
  token: string;
  platform: string;
  version: string;
};

let desktopConfig: DesktopConfig | undefined;

export function isTauri() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function initDesktopConfig() {
  if (!isTauri()) return;
  for (let attempt = 1; ; attempt++) {
    try {
      desktopConfig = await invoke<DesktopConfig>("desktop_config");
      break;
    } catch (error) {
      if (attempt >= 10) throw error;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
  await waitForDesktopServer(desktopConfig);
  axios.defaults.baseURL = desktopConfig.apiBase;
  axios.defaults.headers.common.Authorization = `Bearer ${desktopConfig.token}`;
  axios.defaults.headers.common["x-vidora-workspace"] = "1";
  installDesktopNetworkBridge();
}

// ACT: 握手只代表进程已启动，再确认 Hono 已能接受请求，避免首屏偶发 Network Error。
async function waitForDesktopServer(config: DesktopConfig) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${config.apiBase}/api/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(1500),
        headers: { Authorization: `Bearer ${config.token}` },
      });
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`本地服务未就绪（${config.apiBase}）：${lastError instanceof Error ? lastError.message : String(lastError)}`);
}

// ACT: 兼容迁移期仍在用相对路径的 fetch/EventSource；新代码应直接使用 apiUrl()。
function installDesktopNetworkBridge() {
  if (!desktopConfig) return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input !== "string" || !input.startsWith("/")) return nativeFetch(input, init);
    if (!input.startsWith("/api/")) return nativeFetch(input, init);
    const target = apiUrl(input);
    if (!target.startsWith("http")) return nativeFetch(input, init);
    const headers = new Headers(init?.headers);
    for (const [name, value] of Object.entries(apiHeaders())) if (!headers.has(name)) headers.set(name, value);
    return nativeFetch(target, { ...init, headers });
  }) as typeof fetch;

  const NativeEventSource = window.EventSource;
  if (NativeEventSource) {
    class BridgedEventSource extends NativeEventSource {
      constructor(url: string | URL, init?: EventSourceInit) {
        const raw = typeof url === "string" ? url : url.toString();
        const target = raw.startsWith("/api/")
          ? `${apiUrl(raw)}${raw.includes("?") ? "&" : "?"}token=${encodeURIComponent(desktopConfig!.token)}`
          : raw;
        super(target, init);
      }
    }
    window.EventSource = BridgedEventSource as typeof EventSource;
  }
}

export function getApiBase() {
  return desktopConfig?.apiBase ?? "";
}

export function apiUrl(path: string) {
  return `${getApiBase()}${path}`;
}

export function apiToken() {
  return desktopConfig?.token;
}

export function getDesktopVersion() {
  return desktopConfig?.version ?? "";
}

export function apiHeaders(): Record<string, string> {
  return desktopConfig
    ? { Authorization: `Bearer ${desktopConfig.token}`, "x-vidora-workspace": "1" }
    : { "x-vidora-workspace": "1" };
}
