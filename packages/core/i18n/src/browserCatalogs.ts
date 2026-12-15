import type { Locale } from "./index.ts";

// ACT: 仅使用 JSON 默认导出，避免为每条文案生成额外的命名导出。
const loaders: Record<Exclude<Locale, "zh-CN">, () => Promise<Record<string, string>>> = {
  "zh-TW": async () => (await import("./locales/zhTw.json")).default,
  en: async () => (await import("./locales/en.json")).default,
};

const catalogs = new Map<Locale, Record<string, string>>();

export function getCatalog(locale: Locale) {
  return catalogs.get(locale);
}

export async function loadLocaleCatalog(locale: Locale) {
  if (locale === "zh-CN" || catalogs.has(locale)) return;
  catalogs.set(locale, await loaders[locale]());
}
