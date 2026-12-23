import { createApp, type App } from "vue";
import { createPinia } from "pinia";
import { createPersistedState } from "pinia-plugin-persistedstate";
import { actualPlatform } from "@/lib/platform";
import type { NodeSaveFile } from "@vidora/nodes-scaffold/nodeDocument";
import { pluginServerKey } from "@vidora/plugin-server/vue";
import { createPluginServerHost } from "@/lib/pluginServer";

export async function createCreationApp(): Promise<App<Element>> {
  const [
    { default: appRoot }, { default: router }, { loadSettings, settingsStorage }, { registerLanguage },
    { default: saveFile, registerDownloads }, { registerDesktopProtocol }, { registerDesktopAutoUpdate },
  ] = await Promise.all([
    import("@/App.vue"), import("@/router"), import("@/stores/settings"), import("@/lib/i18n"),
    import("@/lib/saveFile"), import("@/lib/desktopProtocol"), import("@/stores/desktopUpdate"),
  ]);
  await loadSettings();
  const app = createApp(appRoot);
  app.provide<NodeSaveFile>("nodeSaveFile", file => saveFile(file, file.name));
  const pluginServer = createPluginServerHost();
  app.provide(pluginServerKey, pluginServer.createServer);
  app.onUnmount(pluginServer.dispose);
  app.onUnmount(await registerLanguage());
  app.use(createPinia().use(createPersistedState({ storage: settingsStorage })));
  app.use(router);
  await router.isReady();
  app.onUnmount(registerDownloads());
  if (actualPlatform.isDesktop) {
    app.onUnmount(registerDesktopProtocol());
    app.onUnmount(registerDesktopAutoUpdate());
  }
  return app;
}
