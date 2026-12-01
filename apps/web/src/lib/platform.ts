// ACT: 运行模式只在启动时读取；Tauri 生产环境不带 query，也必须识别为桌面端。
const parameters = new URLSearchParams(window.location.search);
const tauriDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const desktop = tauriDesktop || parameters.get("desktop") === "1";
export const immersiveTitlebar = desktop && window === window.top && parameters.get("immersiveTitlebar") === "1";
const platformSimulationValues = ["actual", "browser", "windowsDesktop", "macDesktop"] as const;

// ACT: 模拟只用于前端分支；原生调用始终读取真实平台。
export const actualPlatform = {
  isDesktop: desktop,
  isWindows: /Windows/i.test(navigator.userAgent),
  isMac: navigator.platform.includes("Mac"),
} as const;
export const desktopWindowMenu = desktop && window === window.top && !actualPlatform.isMac;

export const platformSimulation = platformSimulationValues.find(value => value === parameters.get("simulatePlatform")) ?? "actual";
export const isDesktop = platformSimulation === "actual" ? actualPlatform.isDesktop : platformSimulation === "windowsDesktop" || platformSimulation === "macDesktop";
export const isWindows = platformSimulation === "actual" || platformSimulation === "browser" ? actualPlatform.isWindows : platformSimulation === "windowsDesktop";
export const isMac = platformSimulation === "actual" || platformSimulation === "browser" ? actualPlatform.isMac : platformSimulation === "macDesktop";

export function setPlatformSimulation(value: string) {
  if (!platformSimulationValues.some(option => option === value)) throw new Error("不支持的模拟平台");
  if (value === platformSimulation) return;
  const url = new URL(window.location.href);
  if (value === "actual") url.searchParams.delete("simulatePlatform");
  else url.searchParams.set("simulatePlatform", value);
  window.location.replace(url.href);
}
