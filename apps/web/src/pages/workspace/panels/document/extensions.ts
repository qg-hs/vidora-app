import axios from "axios";
import * as vue from "vue";
import { saveSettings, settings } from "@/stores/settings";
import { defineExt, type ExtDefinition, type ExtResource } from "@vidora/ext-scaffold/runtime";

export type InstalledExtension = Omit<ExtDefinition, "load"> & { name: string; enabled: boolean; version: string; loadError?: string; config?: Record<string, unknown> };
const configSaves = new Map<string, Promise<void>>();
let installed: Promise<InstalledExtension[]> | undefined;
let revision = 0;
let configRevision = 0;
const configChanges = new Map<string, { revision: number; config: Record<string, unknown> }>();
const definitions = vue.shallowRef<InstalledExtension[]>([]);
export const extensionAssociations = vue.computed<Record<string, string>>(() => {
  const value = settings.value.documentExtensions;
  return value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string")) : {};
});

export async function setExtensionAssociation(suffix: string, id?: string) {
  if (id) {
    const extensions = await listExtensions();
    if (!extensions.some(extension => extension.id === id && extension.enabled && !extension.loadError
      && (suffix === "canvasNode" ? extension.resourceKind === "canvasNode" : extension.resourceKind === "file" && extension.extensions.includes(suffix)))) {
      throw new Error("所选扩展未启用或不支持此文件类型");
    }
  }
  await saveSettings(current => {
    const previous = current.documentExtensions;
    const associations = previous && typeof previous === "object" && !Array.isArray(previous) ? { ...previous } : {};
    if (id) Object.assign(associations, { [suffix]: id });
    else Reflect.deleteProperty(associations, suffix);
    return { documentExtensions: associations };
  });
}

function invalidateExtensions() {
  installed = undefined;
  revision++;
}

export function listExtensions(refresh = false): Promise<InstalledExtension[]> {
  if (refresh) invalidateExtensions();
  if (!installed) {
    const requestedRevision = revision;
    const requestedConfigRevision = configRevision;
    installed = axios.get<{ data: InstalledExtension[] }>("/api/ext/list", { headers: { "x-vidora-workspace": "1" } })
      .then(({ data }): InstalledExtension[] | Promise<InstalledExtension[]> => {
        if (requestedRevision !== revision) return listExtensions();
        definitions.value = data.data.map(extension => {
          const change = configChanges.get(extension.id);
          return change && change.revision > requestedConfigRevision ? { ...extension, config: change.config } : extension;
        });
        for (const [id, change] of configChanges) if (change.revision <= requestedConfigRevision) configChanges.delete(id);
        return definitions.value;
      }).catch(error => {
        if (requestedRevision !== revision) return listExtensions();
        installed = undefined;
        throw error;
      });
  }
  return installed.then(() => definitions.value);
}

export async function extensionCandidates(resource: ExtResource) {
  await listExtensions();
  return matchingExtensions(resource);
}

function matchingExtensions(resource: ExtResource) {
  const suffix = resource.path.split(".").at(-1)?.toLowerCase();
  return definitions.value.filter(extension => extension.enabled && !extension.loadError && extension.resourceKind === resource.kind
    && (resource.kind === "canvasNode" || extension.extensions.includes(suffix ?? "")));
}

export function extensionIcon(resource: ExtResource) {
  const candidates = matchingExtensions(resource);
  const key = resource.kind === "canvasNode" ? "canvasNode" : resource.path.split(".").at(-1)!.toLowerCase();
  return (candidates.find(extension => extension.id === extensionAssociations.value[key]) ?? (candidates.length === 1 ? candidates[0] : undefined))?.icon;
}

export function extensionConfig(id: string) {
  return definitions.value.find(extension => extension.id === id)?.config ?? configChanges.get(id)?.config ?? {};
}

export function extensionRevision(id: string) {
  return definitions.value.find(extension => extension.id === id)?.version;
}

export function updateExtensionConfig(id: string, config: Record<string, unknown>) {
  configChanges.set(id, { revision: ++configRevision, config });
  definitions.value = definitions.value.map(extension => extension.id === id ? { ...extension, config } : extension);
}

export function saveExtensionConfig(name: string, config: Record<string, unknown>) {
  const snapshot = structuredClone(vue.toRaw(config));
  const saving = (configSaves.get(name) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const { data } = await axios.put<{ data: Record<string, unknown> }>("/api/ext/save", { name, config: snapshot }, { headers: { "x-vidora-workspace": "1" } });
    window.dispatchEvent(new CustomEvent("vidora:ext-config-updated", { detail: { name, config: data.data } }));
  });
  configSaves.set(name, saving);
  return saving;
}

function extensionsUpdated() {
  invalidateExtensions();
  void listExtensions().catch(() => {});
}

function configUpdated(event: Event) {
  const detail = (event as CustomEvent<{ name?: unknown; config?: unknown }>).detail;
  if (typeof detail?.name === "string" && detail.config && typeof detail.config === "object" && !Array.isArray(detail.config)) {
    updateExtensionConfig(detail.name, detail.config as Record<string, unknown>);
  }
}

window.addEventListener("vidora:ext-updated", extensionsUpdated);
window.addEventListener("vidora:ext-config-updated", configUpdated);
import.meta.hot?.dispose(() => {
  window.removeEventListener("vidora:ext-updated", extensionsUpdated);
  window.removeEventListener("vidora:ext-config-updated", configUpdated);
});

export async function resolveExtension(resource: ExtResource, id: string): Promise<ExtDefinition> {
  const extension = (await extensionCandidates(resource)).find(extension => extension.id === id);
  if (!extension) throw new Error(`尚未启用支持此文件的扩展，请到插件管理安装或启用：${resource.label}`);
  const requestedRevision = revision;
  return defineExt({ ...extension, load: async () => {
    if (requestedRevision !== revision) throw new Error("文件扩展已更新，请重新打开");
    const { loadMfPlugin } = await import("@/lib/mfPluginRuntime");
    const definition = await loadMfPlugin<ExtDefinition>("ext", extension.id.slice(4));
    if (definition.id !== extension.id) throw new Error("扩展没有导出对应组件");
    if (requestedRevision !== revision) throw new Error("文件扩展已更新，请重新打开");
    const component = await defineExt(definition).load();
    if (!component?.default || !["object", "function"].includes(typeof component.default)) throw new Error("扩展没有导出对应组件");
    if (requestedRevision !== revision) throw new Error("文件扩展已更新，请重新打开");
    return component;
  } });
}
