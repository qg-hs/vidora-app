import { z } from "zod";
import { chainMethods, queryMethods, runMethods } from "@vidora/ffmpeg/remote";
import { dirname, resolve } from "node:path";
import type { ToolPlugin } from "@vidora/tools-scaffold/runtime";

const fileOutputMethods = new Set(["output", "addOutput", "save", "saveToFile", "concat", "concatenate", "mergeToFile"]);
const queryNames = new Set<string>(queryMethods);
const configSchema = z.strictObject({});
const probeSchema = z.strictObject({
  path: z.string().min(1).describe("工作区媒体文件，相对路径或工作区内的绝对路径"),
  options: z.array(z.string()).optional().describe("原生 ffprobe 探测选项，按参数数组原样传递；结果按 JSON 解析，无需设置输出格式，不能改为其他格式"),
});
const processSchema = z.strictObject({
  options: z.strictObject({
    source: z.string().optional(),
    cwd: z.string().optional(),
    niceness: z.number().optional(),
    priority: z.number().optional(),
    stdoutLines: z.number().optional(),
    timeout: z.number().optional(),
  }).optional().describe("原生 fluent 构造选项；不设置固定超时"),
  steps: z.array(z.strictObject({
    method: z.enum(chainMethods),
    args: z.array(z.json()),
    undefinedArgs: z.array(z.number().int().nonnegative()).optional().describe("需要传 undefined 的参数位置，其他参数保持原值"),
  })).default([]).describe("按 fluent-ffmpeg 顺序配置，方法及其别名沿用宿主；选项、滤镜和文件序列原样传递"),
  operation: z.strictObject({
    method: z.enum([...runMethods, ...queryMethods]),
    args: z.array(z.json()),
    undefinedArgs: z.array(z.number().int().nonnegative()).optional(),
  }).default({ method: "run", args: [] }).describe("最后执行的方法，默认 run；也可 save、screenshots、concat 或查询编码器、格式、滤镜等"),
});

const plugin: ToolPlugin = {
  validateConfig: config => configSchema.parse(config),
  createTools(context) {
    async function execute(request: z.infer<typeof processSchema>, signal?: AbortSignal) {
      let hasInput = Boolean(request.options?.source);
      for (const [index, step] of request.steps.entries()) {
        if (step.method === "input" || step.method === "addInput" || step.method === "mergeAdd") {
          const [path] = step.args;
          if (step.args.length !== 1 || typeof path !== "string" || !path || step.undefinedArgs?.includes(0)) {
            throw new Error(`steps[${index}].${step.method} 只接受一个工作区文件路径，不要传 -i；-f、-safe 等选项放到该输入之后的 inputOptions。`);
          }
          hasInput = true;
        } else if (!hasInput && ["inputOption", "inputOptions", "addInputOption", "addInputOptions", "withInputOption", "withInputOptions"].includes(step.method)) {
          throw new Error(`steps[${index}].${step.method} 必须在添加输入后调用，请先调用 input 或通过 options.source 指定输入。`);
        }
      }
      if (!queryNames.has(request.operation.method)) {
        const parents = new Set<string>();
        for (const { method, args: [path], undefinedArgs } of [...request.steps, request.operation]) {
          if (!fileOutputMethods.has(method) || typeof path !== "string" || !path || path === "-" || undefinedArgs?.includes(0)) continue;
          if (/[\x00-\x1f]/.test(path) || (/^[a-z][a-z\d+.-]*:/i.test(path) && !/^[a-z]:[\\/]/i.test(path))) continue;
          parents.add(dirname(resolve(context.cwd, path)));
        }
        const directories = new Set<string>();
        for (const parent of parents) {
          signal?.throwIfAborted();
          directories.add(await context.resolvePath(parent));
        }
        for (const directory of directories) {
          signal?.throwIfAborted();
          try { await context.files.mkdir(directory, true); }
          catch (error) {
            throw new Error(`无法准备 FFmpeg 输出目录 ${directory}：${error instanceof Error ? error.message : String(error)}`, { cause: error });
          }
        }
      }
      signal?.throwIfAborted();
      let details: unknown;
      let error: Error | undefined;
      let filenames: unknown;
      // ACT: 宿主在 Worker 中执行 JSON 调用，不在工具层重写参数、输出位置或原生执行规则。
      await context.executeFfmpeg({
        directory: context.cwd,
        requestId: crypto.randomUUID(),
        options: request.options ?? {},
        calls: request.steps,
        operation: request.operation,
      }, event => {
        if (event.event === "error") {
          const failure = event.args[0] as { message?: string };
          error = Object.assign(new Error(failure.message ?? "FFmpeg 执行失败"), failure);
        } else if (event.event === "result") details = event.args[0];
        else if (event.event === "filenames") filenames = event.args[0];
        else if (event.event === "end") details = { stdout: event.args[0], stderr: event.args[1], ...(filenames ? { filenames } : {}) };
      }, signal ?? new AbortController().signal);
      signal?.throwIfAborted();
      if (error) throw error;
      return { content: [{ type: "text" as const, text: JSON.stringify(details) }], details };
    }

    return [{
      name: "ffprobe",
      label: "查询媒体信息",
      description: "使用本机 FFprobe 读取工作区媒体的格式、时长、尺寸、帧率和音轨等信息，支持原生探测选项。",
      parameters: z.toJSONSchema(probeSchema, { io: "input", target: "draft-07" }),
      execute(_id, params, signal) {
        const { path, options } = probeSchema.parse(params);
        return execute({ steps: [{ method: "input", args: [path] }], operation: { method: "ffprobe", args: [{ options: options ?? [], json: true }] } }, signal);
      },
    }, {
      name: "ffmpeg",
      label: "处理媒体",
      description: "通过宿主 fluent-ffmpeg 处理工作区媒体。steps 原样传入链式方法及 args，支持全部宿主配置方法和别名、原始 inputOptions/outputOptions、复杂滤镜、多输入、多输出、文件序列及分片。operation 默认 run，也支持 save、screenshots、concat 和能力查询。自动创建 output、save、concat 及其别名显式指定的工作区文件父目录。不自动重命名输出、不限制执行时长，文件覆盖遵循原生规则。",
      promptSnippet: "使用 ffmpeg 处理本地媒体，ffprobe 查询媒体信息；按用户要求选择输出位置。",
      promptGuidelines: [
        '截帧示例：{"steps":[{"method":"input","args":["assets/input.mp4"]},{"method":"seekInput","args":[1]},{"method":"frames","args":[1]},{"method":"output","args":["assets/frame.png"]}]}。',
        'input 只传一个文件路径，不传 -i。每个输入先用 input 添加，再用 inputOptions 配置。concat 清单的前两步示例：[{"method":"input","args":["assets/edit/concat.txt"]},{"method":"inputOptions","args":["-f","concat"]}]。清单内的相对路径以清单所在目录为基准。',
        'inputOptions/outputOptions 按 fluent 原生语法传参，不额外拆分空格。含空格的元数据使用 args:["-metadata","title=a b"]，不要再嵌套数组。先用 operation={"method":"availableEncoders","args":[]} 等查询实际能力，不猜测本机编码器。',
        "除非用户要求覆盖，否则使用新文件名；所有显式路径及参数、滤镜和媒体清单中引用的文件都应位于当前工作区。",
      ],
      parameters: z.toJSONSchema(processSchema, { io: "input", target: "draft-07" }),
      executionMode: "sequential",
      execute(_id, params, signal) {
        return execute(processSchema.parse(params), signal);
      },
    }];
  },
};

export default plugin;
