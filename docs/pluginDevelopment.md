# 维景（vidora）插件开发指南

面向独立插件作者。你只需要**安装维景、创建一个本地测试工作区，以及一个代码编辑器**，不需要克隆维景主仓、不需要访问内置插件源码，也不需要安装维景的私有 npm 包。本文覆盖编写、构建、安装和验证，不涉及市场或发布流程。

| 要实现的能力 | 类型 | 安装文件 |
| --- | --- | --- |
| 让 Agent 执行一个操作 | Tool（Bun 服务端，可选消息界面） | `<name>.tool.js` |
| 给 Agent 提供工作流程、规则和参考资料 | Skill（Markdown，不增加工具权限） | 单个 `SKILL.md` 或含附属文件的 ZIP |

使用提供「插件开发」工具的维景版本，并在你要支持的目标版本上验证。Tool 由**目标维景自带的 SDK** 编译；下文的 `@vidora/…`、`zod` 和 Vue 依赖由它解析，不要把示例里的 SDK 导入改成主仓相对路径，也不要执行 `npm install @vidora/…`。

内置节点和文件扩展随主仓构建为 MF2，不通过本文所述的手动安装；仓库内开发请参阅 [节点脚手架](../packages/nodeScaffold/readme.md) 与 [扩展脚手架](../packages/extScaffold/readme.md)。

## 1. Tool：创建项目、构建、安装

### 目录与版本

在已经打开的维景工作区下，用编辑器创建独立子目录。例如：

```text
<工作区>/
  plugins/prefixText/
    package.json
    plugin.json
    src/index.ts
```

创建 `package.json`。内置构建器从它读取版本；**不需要 `scripts`、依赖声明、`node_modules`、Vite 配置或 `tsconfig.json`**。如果要附带使用说明，把 `readme.md` 放到 `plugin.json` 同级，构建器会将它写入产物。

```json
{
  "private": true,
  "version": "1.0.1"
}
```

`plugin.json` 的 `type` 是 `tool`，`name` 是稳定的小驼峰 ID（最多 96 字符），同时决定产物名；`displayName` 是界面标题。可选 `author` 填你自己的署名，`github` 留空或填写你的 HTTPS GitHub 地址。升级时保留 ID；版本使用完整 SemVer（如 `1.0.1`），不要把版本号加进产物文件名。内置插件由应用统一同步；第三方插件同版本重装会覆盖，提高版本可明确标识更新。

### 方式 A：在维景画布对话中构建

此方式需要已配置可调用工具的对话模型。如果只想用开发工具构建，不想配置或调用模型，走方式 B。

1. 在「设置 → 插件管理」确认内置「插件开发」已启用，打开工作区的画布对话。
2. 源码准备好后，请 Agent **只调用工具构建指定目录，不改写代码**。例如：“调用 `developPlugin`，参数为 `{"action":"build","path":"plugins/prefixText"}`，只构建，不安装。”此处 `path` 是相对于当前工作区的**项目目录**，不是源码文件，也不是绝对路径。
3. 从工具的返回值读取 `path`，例如 `plugins/prefixText/build/prefixText.tool.js`。安装时在「设置 → 插件管理 → 安装插件」选择这个文件；也可在同一个工作区调用 `{"action":"install","path":"plugins/prefixText"}`，并在维景弹出的确认框里确认。应用重启、产物被改动或提示没有构建记录时，走 `install` 前先重新构建。
4. 检查插件是否启用。工具安装后在**下一轮对话**验证。若收到 `installed: true, refreshed: false`，安装已完成，按提示刷新或重新打开工作区，不要反复覆盖安装。

可用 `{"action":"guide","type":"tool"}` 查看当前安装版本内附的 SDK 接口说明，不影响项目文件。

### 方式 B：本机 MCP 直接构建，不调用模型

在「设置 → MCP」开启服务，复制应用生成的 HTTP 或 stdio 配置到 MCP 客户端。保留配置中的实际地址和访问凭证，不要把凭证提交到项目。重新连接，执行 `tools/list` 确认有 `developPlugin`。向 `tools/call` 传入以下参数（将目录换成维景工作区的**绝对路径**）：

```json
{
  "name": "developPlugin",
  "arguments": {
    "target": { "directory": "/Users/me/projects/pluginLab" },
    "args": { "action": "build", "path": "plugins/prefixText" }
  }
}
```

Windows 路径在 JSON 中可写成 `C:/Users/me/projects/pluginLab`。本机构建不传 `connectionId` 或 `canvasId`，不需要打开画布，也不消耗模型调用。维景进程和「插件开发」工具仍须运行。产物生成后，在应用内手动安装即可。这里的 MCP 是**已有的公开调用入口**，不是让开发者直接调用宿主内部 HTTP 接口。

### 构建边界

- 源码和资源放在 `src/`，引用本项目文件使用相对路径。内置构建器不执行第三方 `build.ts`、Vite 配置或 npm 生命周期脚本，不会根据 `package.json` 安装任意依赖。
- Vue 使用内联模板和普通 CSS。不要使用 Sass、CSS Modules、CSS `@import` / `url()` 或从宿主私有路径导入；资源可在组件脚本里静态 `import` 再绑定到模板。不要使用 Bun 宏、自定义构建 loader 或动态拼接前端 import 路径。
- 最小示例使用内置 SDK，编译本身不需要联网。若缺少的依赖由完整 SDK 提供，宿主会先尝试使用本地缓存，再尝试从 `VIDORA_PLUGIN_SDK_URL` 下载与宿主 SDK 版本、系统和架构对应的归档。该变量由维景进程的启动环境配置，值是维护者提供的 HTTPS 目录，不是 npm 源。没有可用的完整 SDK 时，改用内置依赖；补写 npm 依赖不会解决。源码上限 16 MiB、256 个文件和目录，单个安装产物上限 20 MiB。

## 2. Tool 示例：给文本加前缀

**`plugins/prefixText/plugin.json`**

```json
{
  "type": "tool",
  "name": "prefixText",
  "displayName": "文本加前缀",
  "description": "按配置为短文本加前缀。",
  "configRules": [
    { "type": "input", "field": "prefix", "title": "前缀", "value": "备注：" }
  ]
}
```

**`plugins/prefixText/src/index.ts`**

```ts
import { z } from "zod";
import type { ToolPlugin } from "@vidora/tools-scaffold/runtime";

const configSchema = z.strictObject({ prefix: z.string().max(80).default("备注：") });
const inputSchema = z.strictObject({ text: z.string().min(1).max(1000) });

export default {
  validateConfig: value => configSchema.parse(value),
  createTools({ config }) {
    const { prefix } = configSchema.parse(config);
    return [{
      name: "addPrefix",
      label: "添加前缀",
      description: "给输入的短文本添加已配置的前缀。",
      parameters: z.toJSONSchema(inputSchema, { io: "input", target: "draft-07" }),
      async execute(_id, params, signal) {
        signal?.throwIfAborted();
        const text = prefix + inputSchema.parse(params).text;
        return { content: [{ type: "text", text }], details: { text } };
      },
    }];
  },
} satisfies ToolPlugin;
```

**验证：** 构建并安装 `prefixText.tool.js`，在下一轮要求只调用 `addPrefix`，输入 `{"text":"早上好"}`。默认返回 `备注：早上好`。修改插件设置里的前缀，再运行一次确认配置生效。

- `prefixText` 是安装、配置和版本管理的包 ID；`addPrefix` 是实际工具名。一个包可返回多个工具，同一会话的工具名不能冲突。
- `configRules` 是 JSON 表单声明：`field` 对应 `config` 的键，`value` 是默认值。模型看到的 `parameters` 不能替代执行时校验；正则尽量避免前瞻、后顾等部分模型接口不支持的语法。
- 工作区读写优先用 `context.files` 和绑定的 `cwd`；需要画布、提问、技能、媒体能力时检查 `context.canvas`、`question`、`skills`、`media` 是否可用。缺少必要能力时可在 `createTools` 返回 `[]`。耗时任务传递 `signal`，写入前检查取消。工具脚本不是沙箱，运行时具备服务进程的权限。
- 可选消息界面：在 `plugin.json` 增加 `"components": { "addPrefix": "src/resultCard.vue" }`，键与实际工具名相同。组件通过 `defineProps<{ tool: ToolCall; directory?: string }>()` 接收消息；`ToolCall` 从 `@vidora/tools-scaffold/runtime` 导入。不要把配置、密钥或原始调试对象放进 `details`。

## 3. Skill 示例：镜头连续性检查

Skill 不需要 SDK 或编译。在测试工作区创建 `skill/shot-review/SKILL.md`（目录名是单数 `skill`），旁边放 `references/continuity.md`：

```markdown
---
name: shot-review
description: 检查相邻镜头中人物位置、道具和动作是否连续；用于审片或分镜评审。
metadata:
  displayName: 镜头连续性检查
  version: "1.0.1"
  author: your-name
---

# 镜头连续性检查

1. 确定要比较的相邻镜头，不修改原稿。
2. 读取 [连续性清单](references/continuity.md)，逐项核对。
3. 每个疑点给出镜号、依据和修订建议；证据不足单列。
```

`references/continuity.md` 示例：

```markdown
- 人物位置与视线是否接得上？
- 道具是否无故换手、移动或消失？
- 上一镜结束动作与下一镜起始动作是否一致？
```

**验证：** 在该工作区起一轮新对话，输入 `/skill:shot-review 检查这两个镜头`，核对是否读取清单。再用自然语言触发；如果只允许主动选用，在 YAML 顶层添加 `disable-model-invocation: true`。

全局安装时，只有主文可直接安装 `SKILL.md`；有附属文件就压成 ZIP。ZIP 内必须只有一个准确命名的 `SKILL.md`，所有参考文件位于该技能目录里；可在根目录放主文，也可保留一层 `shot-review/`。不要把整个工作区压进去。技能 ID 使用小写短横线命名、最长 64 字符，以 YAML 的 `name` 为准。工作区与全局同 ID 时优先使用工作区版本；全局升级按整个技能目录替换，确保 ZIP 附属文件完整。

## 4. 更新与排错

| 症状 | 先检查 |
| --- | --- |
| 找不到 `developPlugin` | 维景版本是否包含并启用了「插件开发」；画布是否打开，或本机 MCP 是否连接了正确的实例。 |
| 构建找不到入口 / 依赖 | `path` 是否指向工作区内的项目子目录；文件名是否为 `plugin.json`、`package.json` 和 `src/index.ts`；本地依赖是否在 `src/` 且用相对路径。 |
| 能构建但不能安装 | 选择 `build/` 中的实际产物，而不是源码。保留文件名。同 ID 同版本可直接重装覆盖；降级或团队存在本地修改时使用「设置 → 开发者选项 → 手动安装插件」的强制安装，强制安装不跳过格式校验。 |
| 已安装但没生效 | 核对启用状态和加载错误。工具用新一轮对话；技能若同 ID 有工作区版本，先核对实际加载来源。 |

开发时使用独立测试工作区，不把密钥、真实用户素材或绝对路径写入插件。Node 和文件扩展运行在维景前端，Tool 运行在服务端；只安装可信来源的代码。构建和安装通过不代表模型、网络、桌面或媒体能力已经验证。
