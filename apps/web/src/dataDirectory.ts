import { invoke } from "@tauri-apps/api/core";
import "element-plus/theme-chalk/base.css";
import "element-plus/theme-chalk/dark/css-vars.css";
import "./dataDirectory.css";

const filmWall = document.getElementById("filmWall")!;
for (const shots of [[6, 0, 8], [4, 1, 3], [7, 5, 2]]) {
  const reel = document.createElement("div");
  reel.className = "reel";
  const track = document.createElement("div");
  track.className = "reelTrack";
  const group = document.createElement("div");
  group.className = "reelGroup";
  for (const shot of [...shots, ...shots, ...shots]) {
    const frame = document.createElement("div");
    frame.className = "frame";
    frame.style.backgroundPosition = `${shot % 3 * 50}% ${Math.floor(shot / 3) * 50}%`;
    group.append(frame);
  }
  track.append(group, group.cloneNode(true));
  reel.append(track);
  filmWall.append(reel);
}

const messages = {
  zhCn: { title: "数据目录", heading: "选择数据目录", description: "设置、插件和本地数据会保存在这里。", pathLabel: "数据目录",
    useDefault: "恢复默认", browse: "更改", hint: "确认后，下次启动会沿用该目录。", confirm: "确认并继续", starting: "正在启动…",
    unavailable: "已保存的数据目录无法使用。", failed: "无法使用此目录。" },
  zhTw: { title: "資料目錄", heading: "選擇資料目錄", description: "設定、外掛和本機資料會儲存在這裡。", pathLabel: "資料目錄",
    useDefault: "恢復預設", browse: "更改", hint: "確認後，下次啟動會沿用該目錄。", confirm: "確認並繼續", starting: "正在啟動…",
    unavailable: "已儲存的資料目錄無法使用。", failed: "無法使用此目錄。" },
  en: { title: "Data directory", heading: "Choose a data directory", description: "Vidora will store settings, plugins, and local data here.", pathLabel: "Data directory",
    useDefault: "Use default", browse: "Change", hint: "Vidora will use this location next time.", confirm: "Confirm and continue", starting: "Starting Vidora…",
    unavailable: "The saved data directory is unavailable.", failed: "This directory cannot be used." },
};
// 首启不加载主应用；使用系统语言和 Element Plus 的同一套主题变量。
const language = navigator.languages.find(value => /^(zh|en)(-|$)/i.test(value))?.toLowerCase() ?? "en";
const locale = language.startsWith("zh") ? (/-hant|-tw|-hk|-mo/.test(language) ? "zhTw" : "zhCn") : "en";
const copy = messages[locale];
const root = document.documentElement;
root.lang = locale === "zhTw" ? "zh-TW" : locale === "zhCn" ? "zh-CN" : "en";
document.title = copy.title;
for (const key of ["heading", "description", "pathLabel", "useDefault", "browse", "hint", "confirm"] as const) document.getElementById(key)!.textContent = copy[key];

const form = document.querySelector<HTMLFormElement>("#directoryForm")!;
const directory = document.querySelector<HTMLInputElement>("#directory")!;
const browse = document.querySelector<HTMLButtonElement>("#browse")!;
const useDefault = document.querySelector<HTMLButtonElement>("#useDefault")!;
const confirm = document.querySelector<HTMLButtonElement>("#confirm")!;
const error = document.getElementById("error")!;
directory.setAttribute("aria-label", copy.title);

type SetupAppearance = { theme?: string; primaryColor?: string };
type SetupView = { path: string; problem?: string; appearance?: SetupAppearance };
const systemDark = matchMedia("(prefers-color-scheme: dark)");
let appearance: SetupAppearance | undefined;
let defaultDirectory = "";
let busy = false;
let ready = false;

function applyAppearance() {
  const theme = appearance?.theme;
  const dark = theme === "dark" || (theme !== "light" && systemDark.matches);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  const savedPrimary = appearance?.primaryColor;
  const primary = typeof savedPrimary === "string" && /^#[\da-f]{6}$/i.test(savedPrimary) ? savedPrimary : "#d9ed9a";
  root.style.setProperty("--el-color-primary", primary);
  // 保留背景色原值，按实际生效的主色选择对比度更高的文字色。
  const channels = [1, 3, 5].map(offset => parseInt(primary.slice(offset, offset + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  root.style.setProperty("--primaryInk", luminance > 0.23 ? "#151515" : luminance > 0.179 ? "#000" : "#fff");
  root.style.setProperty("--primaryHoverMix", luminance > 0.179 ? "#fff" : "#000");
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
  directory.disabled = browse.disabled = useDefault.disabled = confirm.disabled = true;
  form.setAttribute("aria-busy", "true");
  if (action === "confirm") confirm.textContent = copy.starting;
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
      if (action === "read") defaultDirectory = result.path;
      useDefault.hidden = directory.value === defaultDirectory;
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
      directory.disabled = browse.disabled = useDefault.disabled = confirm.disabled = !ready;
      confirm.textContent = copy.confirm;
      form.removeAttribute("aria-busy");
      if (ready) directory.focus({ preventScroll: true });
    }
  }
}

directory.addEventListener("input", () => {
  useDefault.hidden = directory.value === defaultDirectory;
  setError("");
});
useDefault.addEventListener("click", () => {
  directory.value = defaultDirectory;
  useDefault.hidden = true;
  setError("");
  directory.focus({ preventScroll: true });
});
browse.addEventListener("click", () => void selectDirectory("browse"));
form.addEventListener("submit", event => {
  event.preventDefault();
  void selectDirectory("confirm");
});
void selectDirectory("read");
