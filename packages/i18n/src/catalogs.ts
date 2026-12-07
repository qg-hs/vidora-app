import type { Locale } from "./index.ts";
import zhTw from "./locales/zhTw.json";
import en from "./locales/en.json";

// ACT: 服务端按请求同步翻译，保持字典预加载；简中直接使用原文。
const catalogs: Record<Exclude<Locale, "zh-CN">, Record<string, string>> = {
  "zh-TW": zhTw, en,
};

export function getCatalog(locale: Locale) {
  return locale !== "zh-CN" && Object.hasOwn(catalogs, locale) ? catalogs[locale] : undefined;
}

export function loadLocaleCatalog(_locale: Locale): Promise<void> {
  return Promise.resolve();
}
