import { generalSettings } from "@/stores/settings";
import { isTauri } from "./apiUrl";

type NotificationOptions = { title: string; body?: string; silent?: boolean };

export function getNotificationPermission(): NotificationPermission | "unsupported" | "insecure" {
  if (isTauri()) return "granted";
  if (!window.isSecureContext) return "insecure";
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission() {
  if (isTauri()) {
    const { requestPermission } = await import("@tauri-apps/plugin-notification");
    return requestPermission();
  }
  const permission = getNotificationPermission();
  // ACT: 仅由设置中的点击事件请求授权，Agent 的后台事件不会弹出权限请求。
  return permission === "default" ? Notification.requestPermission() : permission;
}

export async function readNotificationPermission(authorize = false) {
  if (isTauri()) {
    const { isPermissionGranted, requestPermission } = await import("@tauri-apps/plugin-notification");
    const granted = await isPermissionGranted();
    if (!granted && authorize) return requestPermission();
    return granted ? "granted" : "denied";
  }
  return getNotificationPermission();
}

export async function showNotification(options: NotificationOptions): Promise<void> {
  if (!generalSettings.value.agentNotificationsEnabled) return;
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  if (isTauri()) {
    const { isPermissionGranted, requestPermission, sendNotification } = await import("@tauri-apps/plugin-notification");
    const granted = await isPermissionGranted();
    if (!granted && (await requestPermission()) !== "granted") return;
    sendNotification({ title: options.title, body: options.body, silent: options.silent });
    return;
  }
  if (getNotificationPermission() !== "granted") return;
  new Notification(options.title, { body: options.body, silent: options.silent });
}
