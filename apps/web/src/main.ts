import { createApp, h, nextTick, type App } from "vue";
import { ElButton, ElResult } from "element-plus";
import { isRtlLocale, loadLocaleCatalog } from "@vidora/i18n";
import "@/assets/main.scss";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/result/style/css";
import "element-plus/theme-chalk/dark/css-vars.css";

import { createCreationApp } from "@/bootstrap/creation";
import { getApiBase, initDesktopConfig, isTauri } from "@/lib/apiUrl";
import desktopTitlebar from "@/components/desktopTitlebar.vue";
import { actualPlatform, desktopWindowMenu, immersiveTitlebar } from "@/lib/platform";
import { detectLocale, locale, setLocale, translate } from "@vidora/i18n/vue";

// ACT: 桌面 WebView 的默认右键菜单只提供“重新加载/检查元素”，保留输入框和选中文本的原生编辑菜单。
if (actualPlatform.isDesktop) {
  window.addEventListener("contextmenu", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, textarea, [contenteditable]") || window.getSelection()?.toString()) return;
    event.preventDefault();
  });
}

// ACT: 桌面 WebView 不处理 target="_blank"；外部链接统一交给系统浏览器。
if (isTauri()) {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
    const href = anchor.getAttribute("href");
    if (!href || !/^https?:\/\//i.test(href)) return;
    event.preventDefault();
    void import("@tauri-apps/plugin-opener")
      .then(({ openUrl }) => openUrl(href))
      .catch(error => console.warn("打开外部链接失败：", error));
  });
}

const webEntryMs = Math.round(performance.now());
setLocale(detectLocale(navigator.languages));
document.documentElement.classList.toggle("dark", window.matchMedia("(prefers-color-scheme: dark)").matches);
document.documentElement.classList.toggle("desktopImmersive", immersiveTitlebar || desktopWindowMenu);
document.documentElement.lang = locale.value;
document.documentElement.dir = isRtlLocale(locale.value) ? "rtl" : "ltr";
let app: App<Element> | undefined;
const requiresWebView2Update = actualPlatform.isDesktop && actualPlatform.isWindows
  && [Map.groupBy, URL.canParse, Promise.withResolvers].some(method => typeof method !== "function");
let isMounted = false;

async function retryStartup() {
  if (!isTauri()) {
    window.location.reload();
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("restart_app").catch(() => window.location.reload());
}

async function openDesktopLogs() {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("open_desktop_logs").catch(error => console.error("打开日志失败：", error));
}

type FrontendStartupTimings = { webEntryMs: number; apiReadyMs: number; mountedMs: number; webReadyMs: number };

async function notifyDesktopReady(timings?: FrontendStartupTimings) {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("app_ready", { timings });
}
// ACT: 已安装客户端的自动更新不经过 NSIS；启动时阻止缺少所需 API 的旧 WebView2 进入业务页面。
async function initialize() {
  if (requiresWebView2Update) throw new Error("当前 Microsoft Edge WebView2 Runtime 版本过旧。请以管理员身份运行微软最新版安装器；若仍提示已安装，请修复 WebView2 或联系管理员检查更新服务。更新完成后，请完全退出 Vidora 再重新打开。");
  await initDesktopConfig();
  const apiReadyMs = Math.round(performance.now());
  app = await createCreationApp();
  app.mount("#app");
  isMounted = true;
  if (!actualPlatform.isDesktop) return;
  await nextTick();
  const mountedMs = Math.round(performance.now());
  // ACT: 隐藏的 WebView 不依赖 requestAnimationFrame；等待首页挂载和页面资源就绪。
  if (document.readyState !== "complete") {
    await new Promise<void>((resolve) => window.addEventListener("load", () => resolve(), { once: true }));
  }
  await notifyDesktopReady({ webEntryMs, apiReadyMs, mountedMs, webReadyMs: Math.round(performance.now()) });
}

void initialize().catch(async (error) => {
  console.error("页面初始化失败：", error);
  if (isMounted) app?.unmount();
  const errorMessage = error instanceof Error ? error.message : String(error);
  if (isTauri()) {
    void import("@tauri-apps/api/core").then(({ invoke }) => invoke("log_desktop_error", {
      message: `${errorMessage}${getApiBase() ? ` apiBase=${getApiBase()}` : ""}`,
    })).catch(() => {});
  }
  // ACT: API 未就绪时还没有读到保存的语言，错误页尽力使用当前系统语言，字典失败也照常显示。
  await loadLocaleCatalog(locale.value).catch(() => setLocale("zh-CN"));
  document.documentElement.lang = locale.value;
  document.documentElement.dir = isRtlLocale(locale.value) ? "rtl" : "ltr";
  createApp({
    render: () => [immersiveTitlebar ? h(desktopTitlebar) : null, h(ElResult, {
      icon: "error",
      title: requiresWebView2Update ? translate("需要更新 WebView2") : translate("启动失败"),
      subTitle: translate(errorMessage),
    }, {
      extra: () => [h(ElButton, {
        type: "primary",
        onClick: () => requiresWebView2Update
          ? window.open("https://developer.microsoft.com/microsoft-edge/webview2/#download", "_blank")
          : void retryStartup(),
      }, () => requiresWebView2Update ? translate("前往微软官网更新") : translate("重启应用")),
      h(ElButton, { onClick: () => void openDesktopLogs() }, () => translate("查看日志"))],
    })],
  }).mount("#app");
  await nextTick();
  // ACT: 错误页也要结束启动动画，但不能消费尚未注册监听的安装请求。
  await notifyDesktopReady().catch((error) => console.error("结束启动画面失败：", error));
});
