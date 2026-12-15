# packages/shared

跨端、跨插件共享的 UI 组件、组合式函数、模型图标和品牌资源。

这里不是基础运行时库（见 [`packages/core/`](../core/readme.md)），也不是插件开发脚手架（见 [`packages/scaffolds/`](../scaffolds/readme.md)）。插件专属的界面和逻辑放在对应插件目录中。

| 目录 | 包名 | 功能 |
| --- | --- | --- |
| `assets/` | `@vidora/assets` | 品牌资源：`logo.svg`、`logo.ico`、`logo.iconset` 等；无运行时代码。 |
| `modelIcons/` | `@vidora/model-icons` | 模型品牌图标映射与 Vue 渲染组件（`getModelIcon`、`modelIcon.vue`）。 |
| `nodeShared/` | `@vidora/node-shared` | 节点共享组件与组合式函数：模型表单、提示词输入、参考素材、媒体预览、生成状态机、PCM 预览等，供内置与第三方节点复用。 |
| `providerWeb/` | `@vidora/provider-web` | 供应商编辑器共享 Vue 组件：源码导入与检查、模型列表、能力字段、预设和保存流程。 |

相关说明：

- 节点共享包用法见 [脚手架与共享包文档](../../docs/06-脚手架与共享包.md)。
- 供应商编辑器组件说明见 [核心基础包文档](../../docs/05-核心基础包-packages.md)。
