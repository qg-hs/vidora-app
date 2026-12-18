import { z } from "zod";
import type { ToolPlugin } from "@vidora/tools-scaffold/runtime";

const configSchema = z.object({
  allowRead: z.boolean().default(true),
  allowCreate: z.boolean().default(true),
  allowUpdate: z.boolean().default(true),
}).strict();

const actionFields = {
  list: ["name", "scope"],
  read: ["name", "scope", "path", "offset", "limit"],
  create: ["name", "scope", "path", "content"],
  update: ["name", "scope", "path", "content", "revision"],
};

const plugin: ToolPlugin = {
  validateConfig: config => configSchema.parse(config),
  createTools({ config, skills }) {
    if (!skills) return [];
    const { allowRead, allowCreate, allowUpdate } = configSchema.parse(config);
    const actions: ["list", ...("read" | "create" | "update")[]] = ["list"];
    if (allowRead) actions.push("read");
    if (allowCreate) actions.push("create");
    if (allowUpdate) actions.push("update");
    const requestSchema = z.object({
      action: z.enum(actions).describe(actions.map(action => `${action}: ${actionFields[action].join("、")}`).join("；")),
      name: z.string().trim().min(1).max(128).optional().describe("技能 ID；list 传入时精确匹配，read/create/update 必填。新技能用不超过 64 字符的小写短横线名称，例如 shot-review"),
      scope: z.enum(["workspace", "global"]).optional().describe("workspace 为当前工作区 skill，global 为全局技能；新建默认 workspace，其他操作默认按同名技能优先级选择"),
      path: z.string().min(1).max(4096).optional().describe("相对于该技能目录的文件路径，默认 SKILL.md；可指定 references 中的资料文件，不带章节锚点"),
      offset: z.number().int().min(1).optional().describe("仅 read：起始行号，从 1 开始，默认第 1 行"),
      limit: z.number().int().min(1).max(2000).optional().describe("仅 read：最多读取多少行（1–2000）；省略则读取到文件末尾"),
      content: z.string().max(200000).optional().describe("create/update 必填：文件完整内容；SKILL.md 必须包含 name 和 description 的 YAML frontmatter"),
      revision: z.string().regex(/^[a-f0-9]{64}$/).optional().describe("仅 update：修改前读取时返回的 revision，原样传入以避免覆盖其他修改"),
    }).strict().superRefine((request, context) => {
      for (const [field, value] of Object.entries(request)) {
        if (field !== "action" && value !== undefined && !actionFields[request.action].includes(field)) {
          context.addIssue({ code: "custom", path: [field], message: `${request.action} 不接受 ${field}` });
        }
      }
    });
    return [{
      name: "skillOperator",
      label: "Skill 操作器",
      description: `统一管理技能。当前允许的操作：${actions.join("、")}。list 按 name 查单个技能，省略 name 列目录；scope 可查询被同名工作区技能覆盖的全局版本。read 读取正文或资料；create 新建且不覆盖；update 用完整内容修改已有文件。除 list 外必填 name，写入还需 content。新建技能先创建 SKILL.md。`,
      promptSnippet: "按需查询技能目录，读取并维护技能及其附带资料。",
      promptGuidelines: allowRead ? [
        "仅在需要使用或维护技能时查询。已知 ID 用 action=list 并传 name；仅在需要发现未知技能时列全量目录。disableModelInvocation=true 的技能仅在用户明确指定时读取使用；确认可调用后用返回的 name、scope 读取完整 SKILL.md。",
        "按当前阶段读取所需 references；path 相对于技能根目录，不带章节锚点。长资料可用 limit 按行读，续读用返回的 nextOffset 作为 offset。跨技能引用按 ID 查询 scope，不假定技能同级。",
        "更新前完整读取目标文件，用返回的 scope、path、revision 提交完整修改。遇到版本冲突先重读，再合并，不原样重试；分段读取的 revision 变化时从起点重读。",
        "已在当前上下文完整读取且适用的技能可以复用。简短说明采用的技能，遵循其阶段和用户要求；只有目录或旧对话摘要不算读取正文，文件不可读时说明缺项，不假称已读取。",
      ] : ["Skill 操作器的正文读取权限已关闭；list 仅提供目录，不代表已经读取或采用技能。"],
      parameters: z.toJSONSchema(requestSchema, { io: "input", target: "draft-07" }),
      executionMode: "sequential",
      async execute(_id, params, signal) {
        const { action, name, scope, path, offset, limit, content, revision } = requestSchema.parse(params);
        signal?.throwIfAborted();
        let result;
        if (action === "list") {
          const entries = skills.list(scope);
          result = { skills: name === undefined ? entries : entries.filter(skill => skill.name === name) };
        } else {
          if (!name) throw new Error("请提供技能名称 name");
          const location = { name, scope, path };
          if (action === "read") {
            const document = await skills.read(location, signal);
            result = document;
            if (offset !== undefined || limit !== undefined) {
              const lines = document.content.split(/(?<=\n)/);
              const start = (offset ?? 1) - 1;
              const end = limit === undefined ? lines.length : start + limit;
              result = { ...document, content: lines.slice(start, end).join(""), nextOffset: end < lines.length ? end + 1 : null };
            }
          } else {
            if (content === undefined) throw new Error("请提供文件完整内容 content");
            result = action === "update"
              ? await skills.update({ ...location, content, revision }, signal)
              : await skills.create({ ...location, content }, signal);
          }
        }
        return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
      },
    }];
  },
};

export default plugin;
