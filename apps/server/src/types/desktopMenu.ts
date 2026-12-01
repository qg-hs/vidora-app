export type DesktopMenuState = {
  revision: string;
  recent: string[];
  hasProject: boolean;
  ready: boolean;
};

export type DesktopMenuRole = "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll" | "hide" | "hideOthers" | "showAll" | "quit";
export type DesktopMenuItem = {
  label: string;
  action?: string;
  role?: DesktopMenuRole;
  shortcut?: string;
  enabled?: boolean;
  divider?: boolean;
  items?: DesktopMenuItem[];
};

export const desktopMenuShortcuts = { openProject: "o", openSettings: "," } as const;

export function recentProjectIndex(action: string, revision: string) {
  const match = /^openRecent:([a-z0-9-]{36}):([0-4])$/.exec(action);
  return match && match[1] === revision ? Number(match[2]) : -1;
}

export function buildDesktopMenu(translate: (label: string) => string, state: DesktopMenuState, mac: boolean): DesktopMenuItem[] {
  const item = (label: string, action: string, enabled = state.ready): DesktopMenuItem => ({
    label: translate(label), action, enabled, shortcut: desktopMenuShortcuts[action as keyof typeof desktopMenuShortcuts],
  });
  const role = (label: string, key: DesktopMenuRole): DesktopMenuItem => ({ label: translate(label), role: key });
  const divider = { label: "", divider: true };
  return [
    { label: "Vidora", items: [
      item("关于", "about"),
      divider,
      { ...item("设置", "openSettings"), label: translate("设置") + "…" },
      item("检查更新", "checkUpdate"),
      divider,
      ...(mac ? [role("隐藏", "hide"), role("隐藏其他应用", "hideOthers"), role("显示全部", "showAll"), divider, role("退出 Vidora", "quit")]
        : [item("退出 Vidora", "quit", true)]),
    ] },
    { label: translate("文件"), items: [
      { ...item("新建或打开项目", "openProject"), label: translate("新建或打开项目") + "…" },
      { label: translate("最近打开的项目"), enabled: state.ready && state.recent.length > 0, items: state.recent.map((label, index) => ({
        label, action: `openRecent:${state.revision}:${index}`, enabled: state.ready,
      })) },
      divider,
      item("在文件管理器中显示当前项目", "revealProject", state.ready && state.hasProject),
    ] },
    { label: translate("编辑"), items: [
      role("撤销", "undo"), role("重做", "redo"), divider,
      role("剪切", "cut"), role("复制", "copy"), role("粘贴", "paste"), role("全选", "selectAll"),
    ] },
    { label: translate("帮助"), items: [item("插件开发指南", "pluginGuide")] },
  ];
}
