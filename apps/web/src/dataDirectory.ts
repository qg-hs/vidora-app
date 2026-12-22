import { invoke } from "@tauri-apps/api/core";
import "./dataDirectory.css";

const messages = {
  zhCn: {
    heading: "选择数据目录", description: "设置、插件和本地数据会保存在这里。", pathLabel: "数据目录", useDefault: "恢复默认",
    browse: "更改", hint: "确认后，下次启动会沿用该目录。", confirm: "确认并继续", starting: "正在启动…",
    unavailable: "原数据目录不可用，请确认新位置。", failed: "无法使用该目录，请检查权限或另选一个文件夹。",
  },
  zhTw: {
    heading: "選擇資料目錄", description: "設定、外掛和本機資料會儲存在這裡。", pathLabel: "資料目錄", useDefault: "還原預設",
    browse: "更改", hint: "確認後，下次啟動會沿用此目錄。", confirm: "確認並繼續", starting: "正在啟動…",
    unavailable: "原資料目錄無法使用，請確認新位置。", failed: "無法使用這個目錄，請檢查權限或選擇其他資料夾。",
  },
  en: {
    heading: "Choose a data directory", description: "Vidora will store settings, plugins, and local data here.", pathLabel: "Data directory", useDefault: "Use default",
    browse: "Change", hint: "Vidora will use this location next time.", confirm: "Confirm and continue", starting: "Starting Vidora…",
    unavailable: "The previous location is unavailable. Confirm a new one.", failed: "This directory cannot be used. Check its permissions or choose another folder.",
  },
};
// 首启不读取工作区设置，也不加载主应用和完整语言字典。
const language = navigator.languages.find(value => /^(zh|en)(-|$)/i.test(value))?.toLowerCase() ?? "en";
const copy = language.startsWith("zh") ? (/-hant|-tw|-hk|-mo/.test(language) ? messages.zhTw : messages.zhCn) : messages.en;
document.documentElement.lang = copy === messages.zhTw ? "zh-TW" : copy === messages.zhCn ? "zh-CN" : "en";
for (const key of ["heading", "description", "pathLabel", "useDefault", "browse", "hint", "confirm"] as const) {
  document.getElementById(key)!.textContent = copy[key];
}

const form = document.querySelector<HTMLFormElement>("#directoryForm")!;
const directory = document.querySelector<HTMLInputElement>("#directory")!;
const browse = document.querySelector<HTMLButtonElement>("#browse")!;
const useDefault = document.querySelector<HTMLButtonElement>("#useDefault")!;
const confirm = document.querySelector<HTMLButtonElement>("#confirm")!;
const error = document.getElementById("error")!;
let busy = false;
let ready = false;

async function selectDirectory(action: "read" | "browse" | "useDefault" | "confirm") {
  if (busy) return;
  busy = true;
  error.hidden = true;
  browse.disabled = useDefault.disabled = confirm.disabled = true;
  if (action === "confirm") confirm.textContent = copy.starting;
  try {
    const result = await invoke<{ path: string; isDefault: boolean; problem?: string } | null>("data_directory_setup", { action });
    if (!result) return; // 确认成功后，桌面端接管窗口和启动流程。
    directory.value = directory.title = result.path;
    useDefault.hidden = result.isDefault;
    if (result.problem) {
      error.textContent = `${copy.unavailable} ${result.problem}`;
      error.hidden = false;
    }
    ready = true;
  } catch (cause) {
    error.textContent = `${copy.failed} ${String(cause)}`;
    error.hidden = false;
  } finally {
    if (action !== "confirm" || !error.hidden) {
      busy = false;
      browse.disabled = useDefault.disabled = confirm.disabled = !ready;
      confirm.textContent = copy.confirm;
    }
  }
}

browse.addEventListener("click", () => void selectDirectory("browse"));
useDefault.addEventListener("click", () => void selectDirectory("useDefault"));
form.addEventListener("submit", event => {
  event.preventDefault();
  if (ready) void selectDirectory("confirm");
});
void selectDirectory("read");
