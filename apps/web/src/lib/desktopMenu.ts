import { computed, onMounted, onScopeDispose, ref, watch, type ShallowRef } from "vue";
import { useRoute, useRouter } from "vue-router";
import axios from "axios";
import { ElMessage } from "element-plus";
import { isRtlLocale } from "@vidora/i18n";
import { locale, t, translate } from "@vidora/i18n/vue";
import { buildDesktopMenu, desktopMenuShortcuts, recentProjectIndex, type DesktopMenuItem, type DesktopMenuState } from "@vidora/server/desktop";
import type { MenuItemOptions, PredefinedMenuItemOptions, SubmenuOptions } from "@tauri-apps/api/menu";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import { desktopUpdateAction, runDesktopUpdate } from "@/stores/desktopUpdate";
import { isTauri } from "@/lib/apiUrl";
import { actualPlatform } from "@/lib/platform";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { waitForControlValue } from "@/lib/mcpControl";

export type DesktopMenuPage = {
  openSettingsPanel(id: string): boolean | undefined;
  openProject?(project: Project): Promise<void>;
  openSelectedDirectory?(directory: string): Promise<void>;
};

type DesktopMenuPicker = { chooseDirectory(): Promise<string | null> };

export function useDesktopMenu(page: ShallowRef<DesktopMenuPage | undefined>, picker: ShallowRef<DesktopMenuPicker | undefined>) {
  const router = useRouter();
  const route = useRoute();
  const workspace = useWorkspaceStore();
  const projectBusy = ref(false);
  const guideVisible = ref(false);
  const lifetime = new AbortController();
  const recent = computed(() => workspace.projectList.slice(0, 5));
  const state = computed<DesktopMenuState>(() => ({
    revision: crypto.randomUUID(),
    recent: recent.value.map(project => [...(project.name.trim() || project.directory)].slice(0, 80).join("")),
    hasProject: route.path === "/workspace" && Boolean(workspace.project),
    ready: Boolean(page.value),
  }));
  const menus = computed(() => buildDesktopMenu(translate, state.value, actualPlatform.isMac));
  const direction = computed(() => isRtlLocale(locale.value) ? "rtl" : "ltr");

  // 在原工作区弹出选择器；只有确认目录后才走离开守卫，拒绝离开或取消不切换项目。
  async function openFromMenu(recentProject?: Project) {
    if (projectBusy.value || workspace.projectLoading || workspace.projectLoadingVisible) return;
    projectBusy.value = true;
    try {
      const initialRoute = route.path;
      const initialDirectory = workspace.project?.directory;
      const directory = recentProject?.directory ?? await picker.value?.chooseDirectory();
      if (!directory || initialRoute !== route.path || initialDirectory !== workspace.project?.directory) return;
      if (route.path === "/workspace" && directory === initialDirectory) return;
      if (route.path !== "/home" && await router.push("/home")) return;
      const home = await waitForControlValue(() => page.value?.openSelectedDirectory ? page.value : undefined,
        AbortSignal.any([lifetime.signal, AbortSignal.timeout(5000)]));
      if (recentProject) await home.openProject?.(recentProject);
      else await home.openSelectedDirectory?.(directory);
    } finally { projectBusy.value = false; }
  }

  async function execute(action: string) {
    if (!actualPlatform.isDesktop) return;
    if (action === "quit" && !actualPlatform.isMac) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
      return;
    }
    if (!page.value) return;
    try {
      if (action === "openSettings" || action === "about") {
        page.value.openSettingsPanel(action === "about" ? "about" : "general");
      } else if (action === "checkUpdate") {
        if (desktopUpdateAction.value === "read") await runDesktopUpdate("read").catch(() => {});
        const checking = desktopUpdateAction.value ? undefined : runDesktopUpdate("check");
        page.value?.openSettingsPanel("about");
        if (!checking) return;
        const snapshot = await checking;
        if (snapshot.error) ElMessage.error(snapshot.error);
        else if (snapshot.channel === "dev") ElMessage.info(translate("开发版本不提供更新检查，请使用正式桌面客户端。"));
        else if (snapshot.updateAvailable) ElMessage.info(translate("发现新版本"));
        else if (!snapshot.installFailure && !snapshot.updating) ElMessage.success(t`当前已是最新版本 v${snapshot.version}`);
      } else if (action === "openProject") {
        await openFromMenu();
      } else if (action === "revealProject" && state.value.hasProject && workspace.project) {
        await useWorkspaceFiles(workspace.project.directory).reveal("");
      } else if (action === "pluginGuide") {
        guideVisible.value = true;
      } else {
        const index = recentProjectIndex(action, state.value.revision);
        const project = recent.value[index];
        if (project) await openFromMenu(project);
      }
    } catch (error) {
      if (lifetime.signal.aborted) return;
      const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message || error.message
        : error instanceof Error ? error.message : translate("操作失败，请重试");
      ElMessage.error(message);
    }
  }

  function receive(event: Event) {
    const action: unknown = (event as CustomEvent<unknown>).detail;
    if (typeof action === "string") void execute(action);
  }

  function shortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || !event.isTrusted || event.repeat || event.isComposing || !event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    const action = key === desktopMenuShortcuts.openProject ? "openProject" : key === desktopMenuShortcuts.openSettings ? "openSettings" : undefined;
    if (!action) return;
    event.preventDefault();
    void execute(action);
  }

  const roleNames = {
    undo: "Undo", redo: "Redo", cut: "Cut", copy: "Copy", paste: "Paste", selectAll: "SelectAll",
    hide: "Hide", hideOthers: "HideOthers", showAll: "ShowAll", quit: "Quit",
  } as const;

  function nativeItem(item: DesktopMenuItem): MenuItemOptions | SubmenuOptions | PredefinedMenuItemOptions {
    if (item.divider) return { item: "Separator" };
    if (item.role) return { item: roleNames[item.role], text: item.label };
    return {
      text: item.label,
      enabled: item.enabled !== false,
      ...(item.shortcut ? { accelerator: `CmdOrCtrl+${item.shortcut.toUpperCase()}` } : {}),
      ...(item.items?.length
        ? { items: item.items.map(nativeItem) }
        : { action: () => { if (item.action) void execute(item.action); } }),
    } as MenuItemOptions | SubmenuOptions;
  }

  let nativeMenu: Awaited<ReturnType<typeof import("@tauri-apps/api/menu")["Menu"]["new"]>> | undefined;

  async function syncNativeMenu() {
    if (!actualPlatform.isMac || !isTauri()) return;
    const { Menu } = await import("@tauri-apps/api/menu");
    nativeMenu = await Menu.new({ items: menus.value.map(nativeItem) });
    await nativeMenu.setAsAppMenu();
  }

  onMounted(() => {
    if (!actualPlatform.isDesktop || window !== window.top) return;
    if (actualPlatform.isMac) {
      window.addEventListener("vidora:desktop-menu", receive);
      watch([state, locale], () => { void syncNativeMenu().catch(error => console.error("同步 mac 菜单失败：", error)); }, { immediate: true, flush: "post" });
    } else window.addEventListener("keydown", shortcut);
  });
  onScopeDispose(() => {
    lifetime.abort();
    window.removeEventListener("vidora:desktop-menu", receive);
    window.removeEventListener("keydown", shortcut);
  });

  return { menus, direction, guideVisible, execute };
}
