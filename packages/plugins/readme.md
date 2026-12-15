# packages/plugins

内置插件与内容目录。这里放具体业务实现和随应用发行的资源；基础运行时库在 [`packages/core/`](../core/readme.md)，跨插件共享组件在 [`packages/shared/`](../shared/readme.md)，插件 SDK 与构建器在 [`packages/scaffolds/`](../scaffolds/readme.md)。

| 目录 | 类型 | 内容与说明 |
| --- | --- | --- |
| `nodes/` | 画布节点（10 个） | `audioGenerationNode`、`audioNode`、`director3dNode`、`frameAnalysisNode`、`imageGenerationNode`、`imageNode`、`textNode`、`trumanMap`、`videoGenerationNode`、`videoNode`；前端以 MF2 插件输出到 `build/mfPlugins/nodes/`，元数据输出到 `build/pluginMetadata/nodes/`。 |
| `tools/` | Agent 工具（12 个） | `askUser`、`assetOperator`、`browser`、`canvas`、`ffmpeg`、`pluginDeveloper`、`sandbox`、`skillOperator`、`trumanMap`、`webFetch`、`webSearch`、`workspace`；每个工具打包为 `build/tools/<name>.tool.js`。 |
| `ext/` | 文件/文档扩展（5 个） | `canvasNode`、`image`、`md`、`media`、`txt`；前端输出到 `build/mfPlugins/ext/`，元数据输出到 `build/pluginMetadata/ext/`。 |
| `skills/` | 内置技能（21 套） | 以 `SKILL.md` 和 `references/`、`assets/` 等附属资料描述的创作方法与流程；不是 workspace 包，构建时复制到 `build/skills/`。 |
| `teams/` | 内置团队（1 个） | `storyboardTeam`，包含团队清单、成员技能、Agent 与知识资料；构建时输出到 `build/agents/`。 |

内置技能名称：`canvasOperations`、`canvasProduction`、`cinematicDirection`、`directingTeam`、`episodicProduction`、`productionRouter`、`shortDramaProduction`、`storyboardDesign`、`vidoraBoardProduction`、`vidoraCharacterDesign`、`vidoraDramaDirector`、`vidoraEditDelivery`、`vidoraGenerationPlan`、`vidoraReferenceBreakdown`、`vidoraRetake`、`vidoraSceneProps`、`vidoraScriptAdaptation`、`vidoraShotReview`、`vidoraSoundDesign`、`vidoraSpatialPrevis`、`vidoraVoiceCasting`。

相关说明：

- 节点开发与清单见 [节点插件文档](../../docs/07-节点插件-packages-nodes.md)。
- 工具插件见 [工具插件文档](../../docs/10-工具插件-packages-tools.md)。
- 技能与团队见 [技能与团队文档](../../docs/11-技能与团队.md)。
- TrumanMap 节点见 [白模预演文档](../../docs/08-白模预演TrumanMap.md)。
