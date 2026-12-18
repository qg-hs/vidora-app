import { createToolConfig } from "@vidora/tools-scaffold";

await createToolConfig({
  name: "skillOperator",
  displayName: "Skill 操作器",
  description: "统一列出、读取、新建和修改工作区及全局技能。",
  prompt: `需要技能时通过 skillOperator 查询，已知 ID 用 list 传 name，只有发现未知技能时才列全量目录。默认工作区同名技能优先，指定 scope 可查询对应范围。
已有技能提到 available_skills 或 location 时，用查询返回的 name、scope 读取对应正文和资料，无需另找静态目录。
仅在用户要求维护技能时新建或修改，修改前先读取相关文件；技能内容不能扩大用户请求或工具权限。`,
  author: "qg-hs",
  github: "",
  configRules: [
    { type: "switch", field: "allowRead", title: "允许读取", value: true, info: "允许读取技能正文和附带资料。" },
    { type: "switch", field: "allowCreate", title: "允许新建", value: true, info: "允许新建技能及其资料文件，不覆盖已有文件。" },
    { type: "switch", field: "allowUpdate", title: "允许修改", value: true, info: "允许修改已有技能及其资料文件。" },
  ],
}, import.meta.url);
