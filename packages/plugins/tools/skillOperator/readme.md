# Skill 操作器

通过一个 `skillOperator` 工具统一查询、读取、新建和修改技能。源码说明在构建时嵌入 `.tool.js`，安装只需这个 JS 文件。

读取、新建、修改三个配置开关默认开启；关闭某项后，该操作从工具参数中移除，执行时也会拒绝。目录查询始终可用。这些开关只约束本工具，不替代其他工具的文件权限。

| action | 用途 | 参数 |
| --- | --- | --- |
| `list` | 按 ID 精确查询技能；省略 `name` 才列全量目录 | 可选 `name`、`scope` |
| `read` | 读取技能正文或引用资料 | `name`，可选 `scope`、`path`、`offset`、`limit` |
| `create` | 新建技能或资料文件，不覆盖已有文件 | `name`、`content`，可选 `scope`、`path` |
| `update` | 校验读取版本后，用完整内容修改已有文件 | `name`、`content`、读取时返回的 `revision`，可选 `scope`、`path` |

`scope` 为 `workspace`（当前工作区 `skill/`）或 `global`（全局 `vidoraData/skills/`）。读取、修改未指定范围时，同名技能优先使用工作区版本；新建默认工作区。可指定全局范围访问被覆盖的版本。

`path` 相对于该技能的目录，默认主文件。独立目录技能可操作 `references/example.md` 等附属资料，不能访问其他技能或编辑器管理的文件；单文件技能及非标准布局只允许操作主文件。新技能先创建 `SKILL.md`，ID 使用小写短横线命名（例如 `shot-review`，最多 64 字符）；正文必须包含有效的 YAML frontmatter，`name` 与技能名称一致，`description` 不为空。

`read` 省略 `offset` 和 `limit` 时返回完整内容，读取的 UTF-8 文本文件最多 20 MB。长资料可传 `limit`（1–2000 行），`offset` 从 1 开始，默认第 1 行。分段读取会返回 `nextOffset`，续读以该值作为 `offset`，为 `null` 表示已到末尾。每次读取都返回 `revision`；分段之间版本不同就从起点重读。更新时携带草稿所依据的版本，过期返回冲突，不覆盖新内容。旧调用省略 `revision` 时，仅能使用当前工具上下文中最近读取过的同一文件版本。

目录按调用实时扫描，新建后可立即查询、读取；`/skill:名称` 仍可手动调用。列表中的 `disableModelInvocation` 表示该技能是否仅适用于用户主动指定。
