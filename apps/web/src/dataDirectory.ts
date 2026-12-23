import { invoke } from "@tauri-apps/api/core";
import "element-plus/theme-chalk/base.css";
import "element-plus/theme-chalk/dark/css-vars.css";
import "./dataDirectory.css";

const messages = {
  zhCn: { title: "数据目录", description: "设置和本地数据会保存在这里。", browse: "浏览", confirm: "继续",
    unavailable: "已保存的数据目录无法使用。", failed: "无法使用此目录。" },
  zhTw: { title: "資料目錄", description: "設定和本機資料會儲存在這裡。", browse: "瀏覽", confirm: "繼續",
    unavailable: "已儲存的資料目錄無法使用。", failed: "無法使用此目錄。" },
  en: { title: "Data directory", description: "Settings and local data will be stored here.", browse: "Browse", confirm: "Continue",
    unavailable: "The saved data directory is unavailable.", failed: "This directory cannot be used." },
};
// 首启不加载主应用；使用系统语言和 Element Plus 的同一套主题变量。
const language = navigator.languages.find(value => /^(zh|en)(-|$)/i.test(value))?.toLowerCase() ?? "en";
const locale = language.startsWith("zh") ? (/-hant|-tw|-hk|-mo/.test(language) ? "zhTw" : "zhCn") : "en";
const copy = messages[locale];
const root = document.documentElement;
root.lang = locale === "zhTw" ? "zh-TW" : locale === "zhCn" ? "zh-CN" : "en";
document.title = copy.title;
for (const key of ["description", "browse", "confirm"] as const) document.getElementById(key)!.textContent = copy[key];

const form = document.querySelector<HTMLFormElement>("#directoryForm")!;
const directory = document.querySelector<HTMLInputElement>("#directory")!;
const browse = document.querySelector<HTMLButtonElement>("#browse")!;
const confirm = document.querySelector<HTMLButtonElement>("#confirm")!;
const error = document.getElementById("error")!;
directory.setAttribute("aria-label", copy.title);

type SetupAppearance = { theme?: string; primaryColor?: string };
type SetupView = { path: string; problem?: string; appearance?: SetupAppearance };
const systemDark = matchMedia("(prefers-color-scheme: dark)");
let appearance: SetupAppearance | undefined;
let busy = false;
let ready = false;

function applyAppearance() {
  const theme = appearance?.theme;
  const dark = theme === "dark" || (theme !== "light" && systemDark.matches);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  const savedPrimary = appearance?.primaryColor;
  if (typeof savedPrimary === "string" && /^#[\da-f]{6}$/i.test(savedPrimary)) {
    root.style.setProperty("--el-color-primary", savedPrimary);
  } else {
    root.style.removeProperty("--el-color-primary");
  }
  // 保留背景色原值，按实际生效的主色选择对比度更高的文字色。
  const primary = getComputedStyle(root).getPropertyValue("--el-color-primary").trim();
  if (!/^#[\da-f]{6}$/i.test(primary)) return;
  const luminance = [1, 3, 5].map(offset => parseInt(primary.slice(offset, offset + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  root.style.setProperty("--primaryInk", luminance[0]! * 0.2126 + luminance[1]! * 0.7152 + luminance[2]! * 0.0722 > 0.179 ? "#000" : "#fff");
}
systemDark.addEventListener("change", applyAppearance);
applyAppearance();

function setError(message: string, invalid = false) {
  error.textContent = message;
  error.hidden = !message;
  if (invalid) directory.setAttribute("aria-invalid", "true");
  else directory.removeAttribute("aria-invalid");
}

async function selectDirectory(action: "read" | "browse" | "confirm") {
  if (busy || (action !== "read" && !ready)) return;
  busy = true;
  directory.disabled = browse.disabled = confirm.disabled = true;
  form.setAttribute("aria-busy", "true");
  let starting = false;
  try {
    const result = await invoke<SetupView | null>("data_directory_setup", {
      action,
      path: action === "confirm" ? directory.value : undefined,
      language: action === "read" ? root.lang : undefined,
    });
    if (action === "confirm") {
      starting = true; // 保持禁用，直到桌面端交接给主窗口。
    } else if (result) {
      directory.value = result.path;
      ready = true;
      appearance = result.appearance;
      applyAppearance();
      setError(result.problem ? `${copy.unavailable} ${result.problem}` : "");
    }
  } catch (cause) {
    setError(`${copy.failed} ${String(cause)}`, action === "confirm");
  } finally {
    if (!starting) {
      busy = false;
      directory.disabled = browse.disabled = confirm.disabled = !ready;
      form.removeAttribute("aria-busy");
      if (ready) directory.focus({ preventScroll: true });
    }
  }
}

directory.addEventListener("input", () => setError(""));
browse.addEventListener("click", () => void selectDirectory("browse"));
form.addEventListener("submit", event => {
  event.preventDefault();
  void selectDirectory("confirm");
});
void selectDirectory("read");
