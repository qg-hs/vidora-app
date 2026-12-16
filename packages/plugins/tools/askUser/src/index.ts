import { z } from "zod";
import type { ToolPlugin } from "@vidora/tools-scaffold/runtime";

const optionsSchema = z.array(z.string().trim().min(1).max(300)).max(20)
  .refine(options => new Set(options).size === options.length, "选项不能重复");

const fieldSchema = z.object({
  field: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,63}$/)
    .refine(field => !["constructor", "prototype", "__proto__"].includes(field), "字段名不可用")
    .describe("唯一的小驼峰字段名，例如 duckRef；仅英文字母和数字，不能包含下划线或短横线"),
  title: z.string().trim().min(1).max(200),
  type: z.enum(["input", "textarea", "radio", "checkbox", "select", "inputNumber", "switch"]),
  required: z.boolean().optional(),
  options: optionsSchema.optional().transform(options => options?.length ? options : undefined)
    .describe("radio、checkbox、select 类型必须提供非空选项"),
  placeholder: z.string().trim().max(300).optional(),
}).refine(field => !["radio", "checkbox", "select"].includes(field.type) || !!field.options?.length,
  "选择类字段必须提供选项");

const questionSchema = z.object({
  title: z.string().trim().min(1).max(100).describe("提问卡片标题，简要概括本次需要确认的内容"),
  question: z.string().trim().min(1).max(4000).describe("必填：问题或整组问题的说明；使用 fields 时也必须提供"),
  // Agent 已归一化可选参数的 null；这里再把模型填入的 [] 按未提供处理。
  options: optionsSchema.max(8).optional().transform(options => options?.length ? options : undefined)
    .describe("仅用于单个选择题；使用 fields 时省略 options 或传 null"),
  fields: z.array(fieldSchema).max(12)
    .refine(fields => new Set(fields.map(field => field.field)).size === fields.length, "字段名不能重复")
    .optional().transform(fields => fields?.length ? fields : undefined)
    .describe("表单字段；一个多选题用一个 checkbox 字段，多个问题各用一个字段。不能与非空顶层 options 混用"),
}).refine(request => !request.fields?.length || request.options === undefined, "动态表单不能同时提供顶层选项");

const plugin: ToolPlugin = {
  validateConfig(config) {
    if (Object.keys(config).length) throw new Error("提问器工具没有配置项");
    return {};
  },
  createTools({ question }) {
    if (!question) return [];
    return [{
      name: "askUser",
      label: "提问器",
      description: "需要用户补充信息或作出选择时调用。单选用顶层 options，选项由 selectedOption 返回，备注单独返回 note；answer 不是选项凭据。多选用 fields 中的一个 checkbox 字段，从 values 读数组。跳过返回 skipped: true。",
      promptSnippet: "单选确认只看 selectedOption，不从 answer 或 note 推断确认；跳过不代表确认通过。",
      parameters: z.toJSONSchema(questionSchema, { io: "input", target: "draft-07" }),
      executionMode: "sequential",
      async execute(id, params, signal) {
        const result = await question.ask(id, questionSchema.parse(params), signal);
        return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
      },
    }];
  },
};

export default plugin;
