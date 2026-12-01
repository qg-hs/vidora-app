import type { Locale } from "./index.ts";

// ACT: 仅使用 JSON 默认导出，避免为每条文案生成额外的命名导出。
const loaders: Record<Exclude<Locale, "zh-CN">, () => Promise<Record<string, string>>> = {
  "zh-TW": async () => (await import("./locales/zhTw.json")).default,
  en: async () => (await import("./locales/en.json")).default,
  ja: async () => (await import("./locales/ja.json")).default,
  ru: async () => (await import("./locales/ru.json")).default,
  vi: async () => (await import("./locales/vi.json")).default,
  th: async () => (await import("./locales/th.json")).default,
  ko: async () => (await import("./locales/ko.json")).default,
  hi: async () => (await import("./locales/hi.json")).default,
  id: async () => (await import("./locales/id.json")).default,
  ms: async () => (await import("./locales/ms.json")).default,
  fil: async () => (await import("./locales/fil.json")).default,
  bn: async () => (await import("./locales/bn.json")).default,
  ur: async () => (await import("./locales/ur.json")).default,
  ta: async () => (await import("./locales/ta.json")).default,
  te: async () => (await import("./locales/te.json")).default,
  mr: async () => (await import("./locales/mr.json")).default,
  pa: async () => (await import("./locales/pa.json")).default,
  ar: async () => (await import("./locales/ar.json")).default,
  fa: async () => (await import("./locales/fa.json")).default,
  tr: async () => (await import("./locales/tr.json")).default,
  pt: async () => (await import("./locales/pt.json")).default,
};

const catalogs = new Map<Locale, Record<string, string>>();

export function getCatalog(locale: Locale) {
  return catalogs.get(locale);
}

export async function loadLocaleCatalog(locale: Locale) {
  if (locale === "zh-CN" || catalogs.has(locale)) return;
  catalogs.set(locale, await loaders[locale]());
}
