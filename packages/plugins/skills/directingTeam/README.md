# 导演协作指南：使用说明

面向 AI 长片、剧集与叙事视频的导演协作工作流，覆盖场次拆解、表演、调度、摄影、提示词编译和连续性审稿。

## 六部门 / Six departments

| 部门 | English | 职责 |
| --- | --- | --- |
| 总导演 | Lead Director | 场次目的、戏剧节拍、人物调度与最终创作裁决 |
| 表演指导 | Performance Director | 潜台词、刺激与反应、微动作、目光与对白 |
| 镜内执行导演 | In-Frame Staging Director | 群演、环境活动、注意力与错峰反应 |
| 摄影指导 | Director of Photography | 构图、机位、运镜、光线与视觉叙事 |
| 提示词导演 | Prompt Director | 将确认后的方案编译为结构化纯文本视频提示词 |
| 场记/连续性监督 | Script & Continuity Supervisor | 跨镜状态、轴线、道具、Take 与提示词版本追溯 |

“六部门”表示六种创作职责，由同一个 skill 协同使用；不代表自动启动六个独立 agent，也不处理现实制片排期或人员管理。

## 能做什么

- 拆解剧本、场次与分镜，形成表演、空间和摄影方案。
- 在用户明确授权后，生成不超过 5000 个非空白字符的纯文本视频提示词。
- 以“六角色 × 全部镜头”的方式检查审稿覆盖。
- 维护连续性、提示词版本、生成 Take 与项目风格记录。
- 从实际生成结果归纳可验证的方法，优先进行局部修复。

本包提供方法、模板和本地校验脚本；本身不提供视频生成服务，也不附带视频模型账号或 API 密钥。

## 使用示例

此技能随 vidora 内置。启用后，在画布对话中选择「导演协作指南」，或输入 `/skill:directing-team`。

```text
/skill:directing-team 分析下面这场戏：
雨夜，两位多年未见的兄弟在即将打烊的面馆重逢。哥哥想借钱，弟弟假装没听懂。
先给六部门导演方案，包括表演、空间、背景活动、摄影和连续性入口。
```

确认方案后：

```text
方案确认，现在授权生成 5000 字内的纯文本视频提示词，并进行六角色逐镜审稿。
```

单部门调用：

```text
/skill:directing-team 请摄影指导检查这组镜头的机位、轴线、视线与运镜动机。
```

## 文件结构

```text
directing-team/
├── SKILL.md          # 技能入口与六部门工作协议
├── agents/           # Codex 显示名称与调用提示
├── references/       # 11 份导演、表演、摄影与审稿参考
├── assets/           # 5 份提示词、连续性与版本记录模板
├── scripts/          # 2 个 Python 校验脚本
├── README.md         # 本说明
└── CHANGELOG.md       # 发布整理记录
```

## 校验生成结果 / Validate outputs

需要 Python 3.9 或更新版本，仅使用标准库。在 skill 文件夹内执行：

```bash
python3 scripts/validate_prompt_text.py /path/to/prompt.txt
python3 scripts/validate_review_coverage.py /path/to/review.md --shots 3
```

第一条检查中文模板字段、镜头编号与字符上限；第二条检查六角色逐镜覆盖。它们验证结构，不评价艺术效果。`--shots` 应填写实际镜头数。

## 版本与来源

创作方法源自 [MasterLeos 的六部门导演组](https://github.com/MasterLeos/leos-six-department-directing-team-skill-v1)；qg-hs 维护 vidora 内置版本。参考链接不表示相关机构为本项目背书。

No LICENSE file is included in this version. / 当前版本未附加许可证文件。
