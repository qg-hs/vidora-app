import { computed, ref, shallowRef } from "vue";
import type { updateSnapshot } from "@vidora/server/desktop";
import { settings } from "@/stores/settings";
import { getDesktopVersion, isTauri } from "@/lib/apiUrl";

export const desktopAutoUpdate = computed(() => settings.value.desktopAutoUpdate === true);
export const desktopUpdateSnapshot = shallowRef<updateSnapshot | null>(null);
export const desktopUpdateAction = ref<"read" | "check" | "download" | "apply" | null>(null);
export const desktopUpdateChecking = computed(() => desktopUpdateAction.value === "check");
export const desktopUpdateError = ref("");
export const hasDesktopUpdate = computed(() => desktopUpdateSnapshot.value?.channel !== "dev"
  && !!(desktopUpdateSnapshot.value?.updateAvailable || desktopUpdateSnapshot.value?.updateReady));

type TauriUpdate = Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater")["check"]>>;
let pendingUpdate: Promise<updateSnapshot> | undefined;
let pendingTauriUpdate: TauriUpdate;
let offeredInstall: string | undefined;

function baseSnapshot(): updateSnapshot {
  return {
    version: getDesktopVersion(), channel: "stable", hash: "tauri", latestVersion: "", latestHash: "",
    error: "", updateAvailable: false, updateReady: false, updating: false, canUpdate: true, canInstallUpdate: true,
  };
}

function publish(snapshot: updateSnapshot) {
  desktopUpdateSnapshot.value = snapshot;
  desktopUpdateError.value = snapshot.error;
  return snapshot;
}

export function stopDesktopUpdateObservation() {
  // Tauri updater 的下载由操作系统网络栈管理；保留接口供页面卸载时调用。
}

async function runTauriUpdate(nextAction: NonNullable<typeof desktopUpdateAction.value>) {
  if (pendingUpdate) return pendingUpdate;
  desktopUpdateAction.value = nextAction;
  desktopUpdateError.value = "";
  pendingUpdate = (async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    if (nextAction === "read") return publish(baseSnapshot());
    if (nextAction === "check") {
      const update = await check();
      pendingTauriUpdate = update;
      return publish({ ...baseSnapshot(), latestVersion: update?.version ?? "", latestHash: update?.version ?? "", updateAvailable: !!update });
    }
    if (nextAction === "download") {
      if (!pendingTauriUpdate) pendingTauriUpdate = await check();
      if (!pendingTauriUpdate) throw new Error("当前没有可用更新");
      const update = pendingTauriUpdate;
      let downloaded = 0;
      let total: number | undefined;
      const snapshot = { ...baseSnapshot(), latestVersion: update.version, latestHash: update.version, updateAvailable: true, updating: true };
      publish(snapshot);
      await update.download(event => {
        if (event.event === "Started") total = event.data.contentLength;
        else if (event.event === "Progress") downloaded += event.data.chunkLength;
        publish({ ...snapshot, updateProgress: { phase: "downloading", received: downloaded, total } });
      });
      return publish({ ...snapshot, updating: false, updateReady: true, updateProgress: undefined });
    }
    if (!pendingTauriUpdate) throw new Error("更新尚未准备完成");
    await pendingTauriUpdate.install();
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
    return desktopUpdateSnapshot.value ?? baseSnapshot();
  })().catch(error => {
    if (!desktopUpdateError.value) desktopUpdateError.value = error instanceof Error ? error.message : String(error);
    throw error;
  }).finally(() => {
    pendingUpdate = undefined;
    desktopUpdateAction.value = null;
  });
  return pendingUpdate;
}

export function registerDesktopAutoUpdate() {
  const intervalMs = 15 * 60 * 1000;
  const activityEvents = ["pointerdown", "keydown", "wheel"];
  let lastActivityAt = -Infinity;
  function markActivity(event: Event) {
    if (event.isTrusted && !document.hidden) lastActivityAt = Date.now();
  }
  for (const event of activityEvents) window.addEventListener(event, markActivity, { passive: true, capture: true });
  void startDesktopUpdate().catch(() => {});
  const interval = window.setInterval(() => {
    const snapshot = desktopUpdateSnapshot.value;
    if (document.hidden || Date.now() - lastActivityAt >= intervalMs || pendingUpdate
      || snapshot?.updating || snapshot?.updateReady || snapshot?.installFailure) return;
    void startDesktopUpdate().catch(() => {});
  }, intervalMs);
  return () => {
    window.clearInterval(interval);
    for (const event of activityEvents) window.removeEventListener(event, markActivity, true);
  };
}

export async function startDesktopUpdate() {
  let snapshot = await runDesktopUpdate("read");
  if (!desktopAutoUpdate.value) {
    snapshot = await runDesktopUpdate("check");
    return snapshot;
  }
  snapshot = await runDesktopUpdate("check");
  if (!snapshot.updateAvailable) return snapshot;
  return runDesktopUpdate("download");
}

export function offerDesktopUpdateInstall(snapshot: updateSnapshot): Promise<updateSnapshot> | updateSnapshot {
  if (!snapshot.canInstallUpdate || !snapshot.updateReady || !snapshot.latestHash || snapshot.error || pendingUpdate) return snapshot;
  const key = `${snapshot.latestVersion}:${snapshot.latestHash}`;
  if (offeredInstall === key) return snapshot;
  offeredInstall = key;
  return runDesktopUpdate("apply");
}

export function runDesktopUpdate(nextAction: NonNullable<typeof desktopUpdateAction.value>) {
  if (!isTauri()) {
    desktopUpdateError.value = "请在桌面客户端中检查更新。";
    return Promise.reject(new Error(desktopUpdateError.value));
  }
  return runTauriUpdate(nextAction);
}
