import { ref, watchEffect } from "vue";
import { uiSettings } from "@/stores/settings";
import { accentTextColor, brandColors, mixColor, primaryInk, syncAppIcon } from "./appIcon";
import { isTauri } from "./apiUrl";

function setButtonPalette(root: HTMLElement, type: string, color: string, hoverColor: string, activeColor: string, dark: boolean) {
  root.style.setProperty(`--vidora-${type}-ink`, primaryInk(color));
  root.style.setProperty(`--vidora-${type}-hover-ink`, primaryInk(hoverColor));
  root.style.setProperty(`--vidora-${type}-active-ink`, primaryInk(activeColor));
  root.style.setProperty(`--vidora-${type}-accent-text`, accentTextColor(color, dark));
}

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
    const surface = dark ? "#141414" : "#ffffff";
    const hoverColor = mixColor(primaryColor, surface, 90);
    const activeColor = mixColor(primaryColor, surface, 83);
    root.style.setProperty("--vidora-primary-hover-bg", hoverColor);
    root.style.setProperty("--vidora-primary-active-bg", activeColor);
    setButtonPalette(root, "primary", primaryColor, hoverColor, activeColor, dark);
    root.style.setProperty("--vidora-accent-text", "var(--vidora-primary-accent-text)");
    const themeStyle = getComputedStyle(root);
    for (const type of ["success", "warning", "danger", "info"]) {
      const color = themeStyle.getPropertyValue(`--el-color-${type}`).trim();
      const hoverColor = themeStyle.getPropertyValue(`--el-color-${type}-light-3`).trim();
      const activeColor = themeStyle.getPropertyValue(`--el-color-${type}-dark-2`).trim();
      if ([color, hoverColor, activeColor].every(value => /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value))) {
        setButtonPalette(root, type, color, hoverColor, activeColor, dark);
      }
    }
    for (let level = 1; level <= 9; level++) {
      root.style.setProperty(`--el-color-primary-light-${level}`,
        `color-mix(in srgb, ${primaryColor} ${100 - level * 10}%, ${dark ? "#141414" : "#fff"})`);
    }
    root.style.setProperty("--el-color-primary-dark-2", `color-mix(in srgb, ${primaryColor} 80%, ${dark ? "#fff" : "#000"})`);
    const brand = brandColors(primaryColor, dark);
    root.style.setProperty("--brandLogoStart", brand.start);
    root.style.setProperty("--brandLogoMiddle", brand.middle);
    root.style.setProperty("--brandLogoEnd", brand.end);
    root.style.setProperty("--brandLogoInk", brand.ink);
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
