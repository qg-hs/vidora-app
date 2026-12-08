import { resolveRequestLocale, runWithLocale, t } from "@/lib/i18n";
import { AsyncLocalStorage } from "node:async_hooks";
import type { HttpRequest as Request } from "@/lib/httpRequest";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { realpath, stat, mkdir, readdir, readFile } from "@vidora/file";
import { z } from "zod";
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import type { CanvasContext } from "@vidora/tools-scaffold/runtime";
import type { McpTool } from "@vidora/mcp";
import { createAgentTools } from "@/agent/tools";
import { run as runAgent } from "@/agent";
import conf from "@/utils/conf";
import { callControl, getConnection, getControlHealth, listConnections } from "@/utils/mcp/control";
import { getOperation, startOperation } from "@/utils/mcp/jobs";
import { appOperations, runAppOperation, type InstallDetails } from "@/utils/mcp/operations";
import { listTools } from "@/utils/plugins/tools";
import { runPluginDevelopment } from "@/utils/plugins/development";
import { isLocalHostRequest, isLocalWorkspaceRequest } from "@/utils/workspace";
import { isWithin, lockWorkspaceFiles, protectWorkspaceRoot, renameWorkspaceFile, removeWorkspaceFile, resolveWorkspacePath, writeWorkspaceFile } from "@/utils/workspace/files";
import { getRuntimePlatform } from "@/lib/platform";
import { thinkingLevels } from "@/lib/modelReasoning";

const targetSchema = z.strictObject({ connectionId: z.uuid().optional(), directory: z.string().min(1).max(4096).optional(), canvasId: z.string().min(1).max(256).optional() });
const requestSchema = z.strictObject({ target: targetSchema.optional(), args: z.record(z.string(), z.unknown()) });
const localMcpRequest = new AsyncLocalStorage<boolean>();
export function runInMcpRequest<T>(request: Request, operation: () => T): T {
  // 逐次判定实际调用来源，不能沿用初始化 MCP 会话时的本机权限。
  const local = isLocalHostRequest(request)
    && !Object.keys(request.headers).some(key => key === "forwarded" || key === "x-real-ip" || key.startsWith("x-forwarded-"));
  return localMcpRequest.run(local, () => runWithLocale(resolveRequestLocale(request.get("accept-language")), operation));
}

let authorizationController = new AbortController();
for (const key of ["settings.mcp.enabled", "settings.mcp.token"] as const) conf.onDidChange(key, () => {
  authorizationController.abort();
  authorizationController = new AbortController();
});

async function resolveDirectory(directory?: string) {
  if (!directory || !isAbsolute(directory)) throw new Error("请在 target.directory 指定绝对工作目录，或先打开项目");
  const path = await realpath(directory);
  if (!(await stat(path)).isDirectory()) throw new Error("工作目录不是文件夹");
  if (!getRuntimePlatform().local) {
    const root = await realpath(resolve(dirname(conf.path), "workspaces"));
    if (!isWithin(root, path)) throw new Error("服务器部署只能使用 data/workspaces 内的工作区");
  }
  return path;
}

async function resolveTarget(target: z.infer<typeof targetSchema> = {}, requireDirectory = true) {
  const requestedDirectory = target.directory ? await resolveDirectory(target.directory) : undefined;
  const connection = getConnection(target.connectionId, requestedDirectory);
  if (target.connectionId && requestedDirectory && connection?.state.directory !== requestedDirectory) throw new Error("目标页面的工作区已切换，请重新获取 getAppState");
  if (target.canvasId && connection?.state.canvasId !== target.canvasId) throw new Error("目标画布已切换，请重新获取 getAppState");
  const directory = requireDirectory ? requestedDirectory ?? await resolveDirectory(connection?.state.directory ?? undefined) : undefined;
  return { connection, directory };
}

async function getInstallTarget(target: z.infer<typeof targetSchema>, signal: AbortSignal) {
  const { connection } = await resolveTarget(target, false);
  if (!connection) throw new Error("请先打开 vidora 桌面或网页");
  if (!isLocalWorkspaceRequest(connection.req)) throw new Error(t`请在桌面端或服务器本机确认安装插件`);
  const directory = target.directory ? connection.state.directory ?? undefined : undefined;
  const installSignal = AbortSignal.any([signal, connection.signal]);
  installSignal.throwIfAborted();
  return {
    signal: installSignal,
    async confirm(details: InstallDetails) {
      const confirmed = await callControl(connection.id, "confirmPluginInstall", details, installSignal, directory);
      installSignal.throwIfAborted();
      if (confirmed !== true) throw new Error(`${t`安装插件`} · ${t`已取消`}`);
      return installSignal;
    },
  };
}

async function refreshResources(details: Record<string, unknown>, signal: AbortSignal) {
  const refreshErrors: string[] = [];
  for (const connection of listConnections()) {
    try { await callControl(connection.id, "refreshResources", details, signal); }
    catch (error) { refreshErrors.push(error instanceof Error ? error.message : String(error)); }
  }
  return refreshErrors.length ? { refreshErrors } : {};
}

function wrapTool(name: string, description: string, schema: object, execute: (args: Record<string, unknown>, target: z.infer<typeof targetSchema>, signal: AbortSignal) => Promise<unknown>): McpTool {
  // 插件 JSON Schema 的根引用在包裹后仍指向原来的参数对象。
  const argsSchema = JSON.parse(JSON.stringify(schema).replace(/"\$ref":"#(?=\/|")/g, '"$ref":"#/properties/args'));
  return {
    name, description,
    inputSchema: { type: "object", properties: { target: z.toJSONSchema(targetSchema), args: argsSchema }, required: ["args"], additionalProperties: false },
    async execute(input, signal) {
      const { args, target = {} } = requestSchema.parse(input);
      return execute(args, target, signal);
    },
  };
}

const uiSchemas = {
  openProject: z.strictObject({ directory: z.string().min(1).max(4096) }),
  switchPanel: z.strictObject({ panel: z.enum(["canvas", "document"]) }),
  getDocument: z.strictObject({}),
  openDocument: z.strictObject({ path: z.string().max(4096).optional(), canvasPath: z.string().max(4096).optional(), nodeId: z.string().max(256).optional(), handleId: z.string().max(256).optional() }),
  writeDocument: z.strictObject({ text: z.string().max(10_000_000), expectedText: z.string().max(10_000_000) }),
  getSettings: z.strictObject({}),
  updateSettings: z.strictObject({ patch: z.record(z.string(), z.json()).refine(patch => !["mcp", "stores"].some(key => Object.hasOwn(patch, key)), "不能通过 MCP 修改连接凭证或项目列表") }),
};
const operationStatusSchema = z.strictObject({ jobId: z.uuid() });
const nodeContextSchema = z.strictObject({
  nodeIds: z.array(z.string().min(1).max(256)).min(1).max(20).refine(value => new Set(value).size === value.length, "nodeIds 不能重复，请先去重"),
  fields: z.array(z.enum(["label", "type", "position", "ports", "data", "outputs"])).max(6).optional(),
  dataKeys: z.array(z.string().min(1).max(256)).min(1).max(20).optional(),
  names: z.array(z.string().regex(/^(?:node:)?[a-z][a-zA-Z0-9]{0,63}$/)).min(1).max(20).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
const uiDescriptions: Record<keyof typeof uiSchemas, string> = {
  openProject: "在目标 vidora 页面打开已有工作目录，并等待工作区就绪；操作前获取 getAppState 的 connectionId。",
  switchPanel: "切换工作区的 canvas 画布或 document 文档面板，先保存当前编辑。",
  getDocument: "读取当前文档内容和选择状态。writeDocument 必须携带本次读取的 text 作为 expectedText。",
  openDocument: "打开工作区中的文档文件(path)，或画布中的文本节点(canvasPath、nodeId，可选handleId)。",
  writeDocument: "通过文档编辑器保存当前文档；expectedText 必须匹配当前内容，防止覆盖用户新输入。",
  getSettings: "读取页面当前设置，访问凭证脱敏。",
  updateSettings: "合并保存指定顶层设置项，同时更新页面；不修改 mcp 凭证与 stores 项目列表，嵌套设置应先读取再合并。",
};

export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    // 自定义鉴权头没有固定名称，保留头名并隐藏所有非空值。
    if (key === "headers" && item && typeof item === "object" && !Array.isArray(item)) {
      return [key, Object.fromEntries(Object.entries(item).map(([name, header]) => [name, header ? "[REDACTED]" : header]))];
    }
    return [key, /(?:api.?key|access.?token|refresh.?token|password|secret|authorization)$|^token$/i.test(key) ? (item ? "[REDACTED]" : "") : redactSecrets(item)];
  }));
}

async function assertFileNotOpen(directory: string, path: string) {
  const target = (await resolveWorkspacePath(directory, relative(directory, resolve(directory, path)), true)).path;
  for (const { state } of listConnections()) {
    if (state.directory !== directory) continue;
    const document = state.document as { selection?: { filePath?: string; canvasPath?: string } } | undefined;
    const openPaths = [state.canvasId, document?.selection?.filePath, document?.selection?.canvasPath];
    for (const file of openPaths) {
      if (!file) continue;
      const opened = (await resolveWorkspacePath(directory, relative(directory, resolve(directory, file)), true)).path;
      if (isWithin(target, opened)) throw new Error("文件正在 vidora 中打开，请使用画布或文档工具修改，关闭后再执行文件操作");
    }
  }
}

export async function getMcpTools(): Promise<McpTool[]> {
  const authorizationSignal = authorizationController.signal;
  let pluginError: string | undefined;
  const tools: McpTool[] = [{
    name: "getAppState", description: t`列出连接的 vidora 页面及其 connectionId、工作目录、画布、项目列表；state.tools 不包含节点函数，节点函数需用 getNodeTools 查询。控制多个页面时用 target.connectionId 明确操作对象。服务端工作区工具可显式指定 target.directory。`,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async execute() {
      const workspaceRoot = resolve(dirname(conf.path), "workspaces");
      await mkdir(workspaceRoot, { recursive: true });
      const nodeToolsHint = t`节点函数不在 connections[].state.tools 中。请对目标节点调用 getNodeTools({ nodeIds }) 查询实际函数，再用 nodeTools 调用。批量读取同一批节点的详情和函数用 getNodeContext。导入工作区图片：图片素材节点用 node:setImage；图片生成节点可用 node:setImage 设置输出、node:setReference 导入单张参考图，多张图片用 node:setReferences。`;
      return { connections: listConnections(), controlHealth: getControlHealth(), workspaceRoot, nodeToolsHint, ...(pluginError ? { pluginError } : {}) };
    },
  }];
  tools.push({
    name: "getOperationStatus",
    description: t`查询后台任务状态。developPlugin 和 transcribeAudio 会立即返回 jobId；用该工具查询 pending、succeeded 或 failed 及最终 result/error。任务完成后保留 30 分钟。`,
    inputSchema: z.toJSONSchema(operationStatusSchema),
    async execute(input) {
      const { jobId } = operationStatusSchema.parse(input);
      return getOperation(jobId);
    },
  });
  for (const [name, schema] of Object.entries(uiSchemas)) {
    tools.push(wrapTool(name, uiDescriptions[name as keyof typeof uiSchemas], z.toJSONSchema(schema), async (input, target, signal) => {
      const args = schema.parse(input);
      const { connection, directory } = await resolveTarget(target, !["openProject", "getSettings", "updateSettings"].includes(name));
      if (!connection) throw new Error("请先打开 vidora 桌面或网页");
      if (name === "openProject") await resolveDirectory((args as { directory: string }).directory);
      const result = await callControl(connection.id, name, args, signal, directory);
      return name === "getSettings" || name === "updateSettings" ? redactSecrets(result) : result;
    }));
  }
  tools.push(wrapTool("getNodeContext", "一次读取同一批节点的详情和实际注册函数，减少回填时的控制往返；返回 nodes（getCanvasNodes 结果）和 nodeTools（getNodeTools 结果），各自保留分页信息。", z.toJSONSchema(nodeContextSchema), async (input, target, signal) => {
    const args = nodeContextSchema.parse(input);
    const { connection, directory } = await resolveTarget(target);
    if (!connection) throw new Error("请先打开 vidora 桌面或网页");
    const canvasId = target.canvasId ? { canvasId: target.canvasId } : {};
    const [nodes, nodeTools] = await Promise.all([
      callControl(connection.id, "getCanvasNodes", {
        ...canvasId,
        nodeIds: args.nodeIds,
        ...(args.fields ? { fields: args.fields } : {}),
        ...(args.dataKeys ? { dataKeys: args.dataKeys } : {}),
      }, signal, directory),
      callControl(connection.id, "getNodeTools", {
        ...canvasId,
        nodeIds: args.nodeIds,
        ...(args.names ? { names: args.names } : {}),
        ...(args.limit ? { limit: args.limit } : {}),
      }, signal, directory),
    ]);
    return { nodes, nodeTools };
  }));
  const canvasStub: CanvasContext = { id: "mcp", tools: [], async call() { throw new Error("尚未绑定画布"); } };
  // ACT: 插件损坏时仍保留应用管理工具，允许读取错误并修复插件。
  const definitions = await createAgentTools(dirname(conf.path), canvasStub, undefined, false).catch(error => {
    pluginError = error instanceof Error ? error.message : String(error);
    return [];
  });
  const backgroundToolNames = new Set(["developPlugin", "transcribeAudio"]);
  async function executeAgentTool(definition: (typeof definitions)[number], args: Record<string, unknown>, target: z.infer<typeof targetSchema>, signal: AbortSignal) {
    if (definition.name === "developPlugin" && localMcpRequest.getStore() && !target.connectionId && !target.canvasId
      && (args.action === "guide" || (args.action === "build" && target.directory))) {
      const directory = target.directory ? await resolveDirectory(target.directory) : "";
      const details = await runPluginDevelopment(directory, args, signal);
      return { content: [{ type: "text", text: JSON.stringify(details ?? null) }], details };
    }
    const { connection, directory } = await resolveTarget(target);
    if (["write", "edit"].includes(definition.name) && typeof args.path === "string") await assertFileNotOpen(directory!, args.path);
    const canvas: CanvasContext | undefined = connection ? {
      id: connection.state.canvasId ?? "mcp", tools: connection.state.tools,
      call: (request, callSignal) => callControl(connection.id, request.name, request.args, callSignal ?? signal, directory),
    } : undefined;
    const current = (await createAgentTools(directory!, canvas, undefined, false)).find(tool => tool.name === definition.name);
    if (!current) throw new Error("工具已禁用，或所需 vidora 页面未连接，请重新读取工具列表");
    // ACT: MCP 没有 Pi 对话；仅提供宿主注入的能力，不绕过会话权限开放 Pi 的嵌套工具调用。
    const context = new Proxy({ cwd: directory, mode: "rpc", hasUI: false, model: undefined, signal }, {
      get(value, key) { if (Reflect.has(value, key)) return Reflect.get(value, key); throw new Error(t`MCP 不提供内置 Agent 会话能力：${String(key)}`); },
    }) as unknown as ExtensionToolContext;
    return current.execute(crypto.randomUUID(), args, signal, undefined, context);
  }
  for (const definition of definitions) {
    if (tools.some(tool => tool.name === definition.name)) throw new Error(t`MCP 工具名称重复：${definition.name}`);
    const description = [definition.description, ...(definition.promptGuidelines ?? [])].join("\n");
    if (backgroundToolNames.has(definition.name)) {
      tools.push(wrapTool(definition.name, `${description}\n需要页面执行的调用会启动后台任务并立即返回 jobId；用 getOperationStatus({ jobId }) 查询结果，不要把它当成同步返回值。`, definition.parameters, async (args, target, signal) => {
        if (definition.name === "developPlugin" && localMcpRequest.getStore() && !target.connectionId && !target.canvasId
          && (args.action === "guide" || (args.action === "build" && target.directory))) {
          return executeAgentTool(definition, args, target, signal);
        }
        const { connection } = await resolveTarget(target);
        if (!connection) throw new Error("请先打开 vidora 桌面或网页");
        return startOperation(definition.name, jobSignal => executeAgentTool(definition, args, target, jobSignal));
      }));
      continue;
    }
    tools.push(wrapTool(definition.name, description, definition.parameters, (args, target, signal) => executeAgentTool(definition, args, target, signal)));
  }
  const fileSchema = z.strictObject({
    action: z.enum(["list", "mkdir", "rename", "remove", "readBinary", "writeBinary"]), path: z.string().max(4096).default(""),
    target: z.string().max(4096).optional(), recursive: z.boolean().default(false),
    base64: z.string().max(28_000_000).base64().optional(), exclusive: z.boolean().default(true),
  });
  tools.push(wrapTool("workspaceFiles", "列出、创建目录、重命名或删除工作区文件；readBinary/writeBinary通过base64传输不超过20MB的媒体，写入默认不覆盖。文本读写复用已启用的文件工具；打开中的画布或文档必须通过专门工具修改。", z.toJSONSchema(fileSchema, { io: "input" }), async (input, target, signal) => {
    const args = fileSchema.parse(input);
    const workspaceTool = (await listTools()).find(tool => tool.name === "workspace");
    if (!workspaceTool?.enabled || workspaceTool.loadError) throw new Error("工作区文件工具未启用或加载失败");
    if (!["list", "readBinary"].includes(args.action) && "readOnly" in workspaceTool.config && workspaceTool.config.readOnly === true) throw new Error("当前工作区文件工具为只读模式");
    const { directory } = await resolveTarget(target);
    const source = await resolveWorkspacePath(directory!, args.path);
    signal.throwIfAborted();
    if (args.action === "list") return (await readdir(source.path, { withFileTypes: true })).filter(item => item.isFile() || item.isDirectory()).map(item => ({ name: item.name, type: item.isDirectory() ? "directory" : "file" }));
    if (args.action === "readBinary") {
      const info = await stat(source.path);
      if (!info.isFile() || info.size > 20 * 1024 * 1024) throw new Error("文件必须是不超过20MB的普通文件");
      return { path: args.path, base64: (await readFile(source.path, { signal })).toString("base64") };
    }
    protectWorkspaceRoot(directory!, source.path);
    await assertFileNotOpen(directory!, args.path);
    const destination = args.action === "rename" && args.target ? await resolveWorkspacePath(directory!, args.target) : undefined;
    if (args.action === "rename" && !destination) throw new Error("重命名需要提供 args.target");
    if (destination) {
      protectWorkspaceRoot(directory!, destination.path);
      destination.path = resolve(dirname(destination.path), basename(resolve(directory!, args.target!)));
    }
    const release = await lockWorkspaceFiles([source.path, ...(destination ? [destination.path] : [])]);
    try {
      if (args.action === "writeBinary") {
        if (args.base64 === undefined) throw new Error("写入二进制文件需要 base64");
        const bytes = Buffer.from(args.base64, "base64");
        if (bytes.length > 20 * 1024 * 1024) throw new Error("文件不能超过20MB");
        await writeWorkspaceFile(source.path, bytes, args.exclusive);
      } else if (args.action === "mkdir") await mkdir(source.path);
      else if (destination) await renameWorkspaceFile(source.path, destination.path);
      else await removeWorkspaceFile(directory!, source.path, args.recursive);
    } finally { release(); }
    return { success: true };
  }));
  tools.push(wrapTool("listAppOperations", "按需查询插件、媒体供应商、素材库和 Agent 历史管理操作及其参数。先查询 schema，再调用 appOperation。", z.toJSONSchema(z.strictObject({ name: z.string().optional() })), async args => {
    return appOperations.filter(item => !args.name || item.name === args.name).map(({ name, description, parameters, path }) => {
      const schema = z.toJSONSchema(parameters);
      if (path.startsWith("/api/agent/")) {
        delete schema.properties?.directory;
        schema.required = schema.required?.filter(key => key !== "directory");
      }
      return { name, description, parameters: schema };
    });
  }));
  tools.push(wrapTool("appOperation", "执行 listAppOperations 公布的应用管理操作，parameters 必须符合对应 schema。文件与节点操作使用专门工具；安装来源、覆盖和卸载须符合用户请求。", z.toJSONSchema(z.strictObject({ name: z.string(), parameters: z.record(z.string(), z.json()) })), async (args, target, signal) => {
    const operation = appOperations.find(item => item.name === args.name);
    if (!operation) throw new Error("应用操作不存在，请查询 listAppOperations");
    const parameters = { ...args.parameters as Record<string, unknown> };
    if (operation.path.startsWith("/api/agent/")) parameters.directory = (await resolveTarget(target)).directory;
    const result = await runAppOperation(operation.name, parameters, signal, async details => (await getInstallTarget(target, signal)).confirm(details));
    let refresh = {};
    if (operation.refresh) {
      const name = operation.refresh.nameField ? parameters[operation.refresh.nameField] : (result as { name?: string } | null)?.name;
      refresh = await refreshResources({ type: operation.refresh.type, name,
        ...(operation.name === "deleteMediaProvider" ? { removedProviderId: (parameters.fileName as string).slice(0, -3) } : {}),
      }, signal);
    }
    return { result: redactSecrets(result), ...refresh };
  }));
  const runAgentSchema = z.strictObject({
    prompt: z.string().trim().min(1), providerId: z.string().min(1), modelId: z.string().min(1),
    sessionFile: z.string().regex(/^[\w-]+\.jsonl$/).optional(), thinkingLevel: z.enum(thinkingLevels).optional(),
  });
  tools.push(wrapTool("runAgent", "按用户请求调用 vidora 内置 Agent，等待本轮完成并返回对话文件与回复；会使用配置的模型。外部 Agent 可直接操作其他工具，仅需要委托内置 Agent 时调用。支持 MCP 取消，历史保存到工作区。", z.toJSONSchema(runAgentSchema), async (input, target, signal) => {
    const args = runAgentSchema.parse(input);
    const { directory, connection } = await resolveTarget(target);
    const canvas: CanvasContext | undefined = connection ? {
      id: connection.state.canvasId ?? "mcp", tools: connection.state.tools,
      call: (request, callSignal) => callControl(connection.id, request.name, request.args, callSignal ?? signal, directory),
    } : undefined;
    const blocks = new Map<string, string>();
    let sessionFile = args.sessionFile;
    await runAgent({ ...args, cwd: directory!, canvas, signal }, event => {
      if (event.type === "session") sessionFile = event.file;
      if (event.type === "text") blocks.set(event.blockId, event.content ?? (blocks.get(event.blockId) ?? "") + (event.delta ?? ""));
    });
    return { sessionFile, text: [...blocks.values()].join("\n") };
  }));
  return tools.map(tool => ({
    ...tool,
    execute(input, signal) {
      const requestSignal = AbortSignal.any([signal, authorizationSignal]);
      requestSignal.throwIfAborted();
      return tool.execute(input, requestSignal);
    },
  }));
}
