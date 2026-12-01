import { ref, watchEffect } from "vue";
import { uiSettings } from "@/stores/settings";
import { syncAppIcon } from "./appIcon";
import { isTauri } from "./apiUrl";

export function registerAppearance() {
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  const systemDark = ref(systemTheme.matches);
  const updateSystemTheme = (event: MediaQueryListEvent) => { systemDark.value = event.matches; };
  systemTheme.addEventListener("change", updateSystemTheme);
  const stop = watchEffect(() => {
    const { theme, primaryColor, fontScale, radius } = uiSettings.value;
    const dark = theme === "system" ? systemDark.value : theme === "dark";
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.setAttribute("theme-mode", dark ? "dark" : "light");
    root.style.colorScheme = dark ? "dark" : "light";
    root.style.fontSize = `${(16 * fontScale) / 100}px`;
    root.style.setProperty("--ui-radius", `${radius}px`);
    root.style.setProperty("--el-color-primary", primaryColor);
    for (let level = 1; level <= 9; level++) {
      root.style.setProperty(`--el-color-primary-light-${level}`,
        `color-mix(in srgb, ${primaryColor} ${100 - level * 10}%, ${dark ? "#141414" : "#fff"})`);
    }
    root.style.setProperty("--el-color-primary-dark-2", `color-mix(in srgb, ${primaryColor} 80%, ${dark ? "#fff" : "#000"})`);
    // Logo 背景跟随主题色；明暗模式决定背景深浅与 V 的反色。
    const brandBase = dark ? "#141414" : "#fff";
    root.style.setProperty("--brandLogoStart", `color-mix(in srgb, ${primaryColor} ${dark ? 52 : 28}%, ${brandBase})`);
    root.style.setProperty("--brandLogoMiddle", `color-mix(in srgb, ${primaryColor} 40%, ${brandBase})`);
    root.style.setProperty("--brandLogoEnd", `color-mix(in srgb, ${primaryColor} ${dark ? 28 : 54}%, ${brandBase})`);
    root.style.setProperty("--brandLogoInk", dark ? "#f7f8f5" : "#1d1d1d");
    syncAppIcon(primaryColor, dark);
    if (window === window.top && isTauri()) {
      void import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(dark ? "dark" : "light"))
        .catch(error => console.error("同步 Tauri 主题失败：", error));
    }
  });
  return () => {
    stop();
    systemTheme.removeEventListener("change", updateSystemTheme);
  };
}
