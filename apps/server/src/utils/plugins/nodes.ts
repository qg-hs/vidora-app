import { t } from "@/lib/i18n";
import { getBuiltinPlugins } from "@/lib/builtinPlugins";
import { z } from "zod";
import conf from "@/utils/conf";
import { readPackageFile } from "./packageFiles";
import { loadToolModule, parseTool, validateToolConfig } from "./tools";

export const nodeNameSchema = z.string().max(96).regex(/^[a-z][a-zA-Z0-9]*$/);
export const configRulesSchema = z.array(z.record(z.string(), z.json())).max(100);
type ConfigRule = z.infer<typeof configRulesSchema>[number];

const metadataSchema = z.object({
  name: nodeNameSchema,
  displayName: z.string().trim().min(1),
  version: z.string().trim().min(1),
  author: z.string(),
  readme: z.string(),
  github: z.string().refine(value => {
    if (!value) return true;
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.origin === "https://github.com" && !url.username && !url.password;
  }),
  configRules: configRulesSchema,
  server: z.literal("server.tool.js").optional(),
});

async function readNodePackage(name: string) {
  nodeNameSchema.parse(name);
  const { source, modifiedAt } = await readPackageFile("nodes", name, "plugin.json");
  try {
    const metadata = metadataSchema.parse(JSON.parse(source));
    if (metadata.name !== name) throw new Error("name");
    return { ...metadata, installedAt: modifiedAt };
  } catch {
    throw Object.assign(new Error(t`内置节点元数据无效：${name}`), { status: 400 });
  }
}

export async function readNode(name: string) {
  const { server, ...metadata } = await readNodePackage(name);
  return metadata;
}

export async function listNodeServerTools() {
  const disabled = new Set(conf.get("disabledBuiltinNodes", []));
  const enabled = [...getBuiltinPlugins().node].filter(name => !disabled.has(name)).sort((left, right) => left.localeCompare(right));
  const result: { name: string; displayName: string }[] = [];
  for (const name of enabled) {
    const { server } = await readNodePackage(name);
    if (!server) continue;
    const { source } = await readPackageFile("nodes", name, server);
    result.push({ name, displayName: parseTool(source, name).metadata.displayName });
  }
  return result;
}

export async function loadNodeServerTool(name: string) {
  nodeNameSchema.parse(name);
  if (conf.get("disabledBuiltinNodes", []).includes(name)) throw Object.assign(new Error(t`节点 ${name} 未启用`), { status: 400 });
  const node = await readNodePackage(name);
  if (!node.server) throw Object.assign(new Error(t`节点 ${name} 没有配套服务工具`), { status: 400 });
  const { path, source } = await readPackageFile("nodes", name, node.server);
  const loaded = await loadToolModule(path, parseTool(source, name).metadata);
  return { ...loaded, config: validateToolConfig(loaded.plugin, getNodeConfig(node)) };
}

export function configFields(rules: ConfigRule[], conditional = false): { rule: ConfigRule; conditional: boolean }[] {
  return rules.flatMap(rule => {
    const children = Array.isArray(rule.children) ? rule.children.filter(item => item && typeof item === "object" && !Array.isArray(item)) as ConfigRule[] : [];
    const controls = Array.isArray(rule.control) ? rule.control.flatMap(control => control && typeof control === "object" && !Array.isArray(control)
      && Array.isArray(control.rule) ? control.rule.filter(item => item && typeof item === "object" && !Array.isArray(item)) as ConfigRule[] : []) : [];
    return [{ rule, conditional }, ...configFields(children, conditional), ...configFields(controls, true)];
  });
}

export function declaredConfig(rules: ConfigRule[], config: Record<string, unknown>) {
  return Object.fromEntries(configFields(rules).map(({ rule }) => rule)
    .filter(rule => typeof rule.field === "string" && rule.field.length > 0)
    .flatMap(rule => {
      const field = rule.field as string;
      const value = Object.hasOwn(config, field) ? config[field] : rule.value;
      return value === undefined ? [] : [[field, value]];
    }));
}

export function getNodeConfig(node: { name: string; configRules: ConfigRule[] }) {
  const configs = conf.get("nodeConfigs", {});
  return declaredConfig(node.configRules, Object.hasOwn(configs, node.name) ? configs[node.name]! : {});
}

export function validateNodeConfig(rules: ConfigRule[], config: Record<string, unknown>) {
  const parsed = declaredConfig(rules, config);
  for (const { rule, conditional } of configFields(rules)) {
    const required = rule.required === true || (Array.isArray(rule.validate) && rule.validate.some(validation =>
      validation && typeof validation === "object" && !Array.isArray(validation) && validation.required === true));
    if (!required || typeof rule.field !== "string" || !rule.field) continue;
    // ACT: 条件控件由表单决定是否提交；隐藏且未提交的字段不触发必填校验。
    if (conditional && !Object.hasOwn(config, rule.field)) continue;
    const value = Object.hasOwn(parsed, rule.field) ? parsed[rule.field] : undefined;
    if (value == null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length)) {
      const label = typeof rule.title === "string" && rule.title.trim() ? rule.title : rule.field;
      throw Object.assign(new Error(t`请填写${label}`), { status: 400 });
    }
  }
  return parsed;
}
