# 08 白模预演 TrumanMap

> 节点包：`packages/plugins/nodes/trumanMap/`（`@vidora/node-truman-map` 0.16.47）
> 工具包：`packages/plugins/tools/trumanMap/`（Kiln 程序化建模工具）
> 入口：`src/index.vue`；场景编辑器：`src/sceneStudio.vue`
> 数据：工作区 `assets/<节点ID>/scene.json` 与同目录模型文件
> 素材目录：见 [09a 建筑](./09a-TrumanMap建筑素材.md)、[09b 自然](./09b-TrumanMap自然素材.md)、[09c 器物](./09c-TrumanMap器物素材.md)、[09d 交通](./09d-TrumanMap交通素材.md)

## 1. 功能定位

TrumanMap 是一个嵌入画布节点的**三维白模预演工作台**：

- **搭景**：程序化素材库（建筑/自然/器物/交通共约 8600 条）、AI 布景、整套影视景模板、画笔铺地形/道路/河流。
- **演绎**：人物走位、路径点到达/停靠/速度、动作/对白、一键分镜、按对白分镜、剧本预演。
- **分镜**：多机位、镜头段、焦距/景别/角度、跟拍/云台/防抖、时间轴剪辑。
- **环境**：真实时间/日期/经纬度的太阳与月亮、天气（云雨雪雾雷暴沙尘极光）、地形水位。
- **导出**：预演小样 MP4（720p/1080p）、镜头表 HTML/CSV/EDL、分镜图/四视图/场景缩略图、导出到画布节点或素材库。
- **AI**：内置 Agent 通过工具读写场景（`worldBegin` → 编辑 → `worldApply`），也支持宿主总 Agent 的画布/节点工具。
- **独立项目**：可作为独立场景项目打开（`useNodeProject`），不依赖画布。

## 2. 场景文档 `scene.json`

`src/sceneDocument.ts` 定义核心结构：

```ts
type SceneDocument = {
  version: 1;
  objects: SceneObject[];            // 物体（含资产定义、位置/旋转/缩放/颜色/可见/高度/重力/导航）
  objectGroups?: SceneObjectGroup[]; // 物体分组
  cameras?: SceneCamera[];           // 机位与镜头段
  timeline?: { folders?: TimelineFolder[] };
  view: EditorView;                  // 编辑器视角
  gridVisible: boolean;
  display?: { axesVisible?: boolean; shadowsEnabled?: boolean };
  film?: { format?: "16:9" | "2.39:1" | "1.85:1" | "4:3" | "9:16" };
  atmosphere?: SceneAtmosphere;      // 大气/雾
  terrain?: SceneTerrain;            // 高度、材质、水面、画笔、树
  time?: SceneTime;                  // 日期/时刻/经纬度/速度/月相
  weather?: SceneWeather;            // 天气、云雨雪雾、风、极光
  life?: SceneLife;                  // 演绎轨道、路径、动作、对白
};
```

关键子类型：

| 类型 | 说明 |
| --- | --- |
| `SceneObject` | `id`、`name`、`asset`、`position/rotation/scale`、`color`、`visible`、`height`、`gravityEnabled`、`navigation` |
| `SceneAsset` | `id`、`name`、`category`（自然/道具/建筑/基础/本地/生成）、`theme`、`state`、`itemType`、`shape`/`model`/`url`、`blueprint`、`recipe`、`kiln` |
| `SceneTerrain` | `size`、`segments`、`heights`、`surfaces`、`surfaceBlend`、`surfacePaint`、`waterLevels`、`removedTrees`、`seed` |
| `SceneTime` | 日期、小时、纬度、经度、UTC 偏移、北向偏移、速度、暂停、月亮/星空强度 |
| `SceneWeather` | `condition`（晴/阴/雨/雪/雾）、时段、强度、风、图层（云雨雪雾冰雹雷暴沙尘霾暴风雪极光彩虹流星） |
| `SceneLife` | 演绎设置、轨道（走位/动作/对白）、动线路径点、分组、脚本 |

`createSceneDocument()` 创建空场景；`createSceneObject(asset, position)` 创建物体；`sharesSceneContent(a, b)` 快速判断内容是否共享（用于避免重复渲染）。

`src/sceneValidation.ts` 用 Zod 校验文档：物体、地形、相机、时间、天气、演绎；按对象缓存校验结果（快照替换，不原地改）。

## 3. 运行时架构

```mermaid
graph TD
  Index[index.vue] --> Studio[sceneStudio.vue]
  Index --> Agent[holodeckAgent.ts / singleAgent.ts]
  Index --> Doc[sceneDocument.ts / sceneValidation.ts]
  Studio --> Viewport[sceneViewport.ts]
  Studio --> Cameras[sceneCameras.ts / cameraDocument.ts]
  Studio --> Terrain[terrainModel / terrainSurface / terrainMaterial]
  Studio --> Life[lifeDocument / worldLife / performanceTimeline]
  Studio --> Weather[worldWeather / worldAtmosphere / worldCelestials / worldTime]
  Studio --> Brush[sceneBrushStroke / sceneBrushAssets / sceneBrushPanel]
  Studio --> Export[exportRender / exportBundle / previsVideo / shotList]
  Agent --> Tools[aiScene / aiPlacement / aiTerrain / setDressing / setTemplates]
  Viewport --> Assets[assetCatalog / assetLibrary / modelGeometry / gltfModelLoader]
  Life --> Nav[worldLifeNavigation / worldLifeNavTiles]
  Life --> Anim[riggedPerson / skeletalMotion / motionPresets / capsuleRig]
```

### 3.1 节点入口 `index.vue`

| 方法 | 说明 |
| --- | --- |
| `openEditor()` | 打开全屏场景编辑器，加载场景。 |
| `loadScene()` | 从 `assets/<id>/scene.json` 读取并校验；文件缺失时创建空场景。 |
| `writeSceneText` / `scheduleSceneWrite` / `flushSceneWrite` | 防抖写盘、保存队列、跨项目目录快照。 |
| `prepareDirectory()` | 确保 `assets/<节点ID>/` 存在。 |
| `loadModel(asset)` | 加载 GLB/程序化模型并缓存。 |
| `getSceneFiles()`、`sceneFilePath()` | 取得工作区文件上下文与场景路径。 |
| `findCanvasSpot(width, height, gap)` | 在节点右侧寻找不遮挡已有节点的导出位置。 |
| `add(kind, file, label, x, y)` | 把导出图片/视频写入工作区并创建画布节点。 |
| `generateText(...)` | 调用宿主 AI 单次生成（分镜脚本等）。 |
| `listSkills(signal)` | 列出可用技能。 |
| `reportError`、`isMissingFile` | 错误处理与缺失文件识别。 |

节点声明：

- `handles`：输入 `in`（`STRING`，剧本/说明文字）。
- `nodeProject: true`：宿主可把它当独立项目全屏打开。
- `defineOptions.icon`：立方体图标。

保存策略：

- 场景保存为完整 JSON，但**不整份塞进画布节点数据**；画布只保存场景路径/引用。
- 编辑提交后防抖写盘；宿主保存、删除、复制节点前等待写盘完成。
- 复制节点时把整份场景作为快照交给新节点，新节点写入自己的目录。

### 3.2 场景编辑器 `sceneStudio.vue`（6173 行）

职责：

- 布局：3D 画布、世界信息、撤销/重做、导出面板、关闭、底部工具栏（世界/素材/画笔/演绎）。
- 取景窗：选中机位/播放头机位、焦距、景别、角度、跟拍、云台、防抖、路径、关键帧。
- 时间轴：轨道（机位/走位/动作/对白）、片段拖拽/切割/框选、吸附、每秒刻度、成片时间。
- 全屏预演：字幕、画幅安全框、成片机位。
- 面板：素材架、画笔、演绎、世界时间/天气/光照、相机锚点/关键帧编辑器。
- 导出：勾选项、画质、目标（画布/素材库/下载）、进度/预计时间/取消。

关键方法（节选）：`setFilmFormatChoice`、`setVideoEdge`、`setExportPick`、`startExport`、`setTimelineSnapping`、`cameraColor`、`timelineClock`、`currentFilmTime`、`readTimelineHeight`、`setTimelineHeight`、`changeClipRoute`、`changePointArrival`、`changePointDwell`、`changePointEventText`、`pointSpeedTo`、`changeFollowLine`、`changeParkour`。

### 3.3 视口 `sceneViewport.ts`（4960 行）

- `createSceneViewport(canvas, options)`：创建 Three 场景、相机、渲染器、控制器、地形、物体、天气、演绎、相机可视化。
- `createAssetModelContent(asset, model, measuredBounds?)`：把模型转成场景内容，计算包围盒/落地。
- `getSceneTerrainSupport`、`getSceneObjectHeight`、`applySceneObjectPlacement`：地形支撑、落地高度、物体放置。
- `createPrimitive(asset, color)`：基础几何/胶囊人/骨骼人/背景板。
- 缓存：模型、碰撞、导航、合并代理；隐藏视口（Agent 观察）不改全局画幅。

### 3.4 相机与镜头 `cameraDocument.ts`

| 方法 | 说明 |
| --- | --- |
| `setFilmFormat`、`getFilmFrameHeight`、`getFilmSize` | 画幅（16:9/2.39:1/1.85:1/4:3/9:16）与画框尺寸。 |
| `toFraming`、`getCameraBasis`、`getCameraFov`、`getCameraFocalLength` | 机位/注视点/焦距/横滚；相机基向量；焦距与 FOV 互转。 |
| `getPathCurve`、`toPathAnchors`、`sampleCameraPath`、`getPathLength` | 路径曲线（Catmull-Rom）、锚点、采样、长度。 |
| `sampleCameraTake`、`orientCamera`、`applyHandheld`、`applyCameraTracking` | 镜头段采样、朝向、手持抖动、跟拍/云台。 |
| `createSceneCamera`、`splitCameraShot`、`insertCameraShot`、`removeCameraShot` | 机位与镜头段增删/切割。 |
| `getCameraShotAt`、`sampleSceneCamera`、`getProgramCamera`、`getProgramSegments` | 成片机位、镜头覆盖、节目段。 |
| `applyTakeMove`、`applyTakeSize`、`applyTakeAngle`、`describeCameraAngle` | 运镜、景别、角度预设。 |

镜头段包含：`from/to`（成片秒）、`cameraId`、`pose`（位置/注视/焦距/横滚）、`tracking`（aim/follow、平滑、死区、限位、防抖）、`shake`、`easing`、`caption`。

### 3.5 地形与画笔

| 文件 | 职责 |
| --- | --- |
| `terrainModel.ts` | 地形高度场：噪声/笔刷衰减、创建/缩放、取样高度/水位、树木位置、地形绘制。 |
| `terrainSurface.ts` | 地形网格/材质/水面/草木实例：三角网格、裁剪水面、实例化、风、天气。 |
| `terrainMaterial.ts` | 地形材质：表面纹理、画笔纹理、颜色混合、盐壳凹凸、LOD、环境光。 |
| `terrainPaint.ts` | 画笔数据：编码/解码、增量绘制、取样、缩放、最大长度。 |
| `terrainSurfaces.ts` | 表面类型（草地/泥土/沙/岩石/雪/水等）与画笔映射。 |
| `sceneBrushAssets.ts` | 画笔素材：树木、墙、道路、铺装、拱门、水晶等程序化几何。 |
| `sceneBrushStroke.ts` | 笔刷落笔：采样格、模板、预览、取消、骨骼克隆、MSAA 幽灵。 |
| `sceneBrushPanel.vue` | 画笔面板：模式、素材、密度、半径、间距、大小、宽度、高度。 |

### 3.6 演绎与时间轴

| 文件 | 职责 |
| --- | --- |
| `lifeDocument.ts` | 演绎数据结构：导航、锚点、活动、计划、分组、场景设置；Zod 校验。 |
| `lifePlanning.ts` | 给 AI 的演绎上下文：实测包围盒、执行状态、表面取样、可达性。 |
| `lifeObjectVisual.ts` | 演绎中的替身/胶囊人外观：匹配模型、动作、动画。 |
| `lifePanel.vue` | 演绎面板：轨道、片段、数值、事件、保存。 |
| `performanceDocument.ts` | 轨道/片段/路径点/事件 Zod；默认速度、时长、到达、合并、编译、插入。 |
| `performanceClips.ts` | 片段时长/源时间/切割、依赖禁用、路径点偏移、轨道实体化、路径点到达/速度/停靠/事件。 |
| `performanceTimeline.vue` | 时间轴 UI：轨道行、片段拖拽/缩放/切割、框选、吸附、刻度、字幕、对白分镜。 |
| `performancePointEditor.vue` | 路径点编辑器：到达/停靠/高度/惯性/台词/瞬移。 |
| `performanceOverlay.ts` | 3D 动线叠加：路径线、方向、阻塞红色虚线、点标记、拾取。 |
| `performanceEffects.ts` | 演绎特效：粒子/飞散副本/材质克隆/释放。 |
| `performanceRehearsal.ts` | 离屏预演：克隆模型、骨骼、导航缓存、预算/让出、失败回退。 |
| `worldObjectAnimation.ts` | 物体动画：变换/附着/特效、按轨道时间采样、恢复姿态。 |
| `worldLife.ts` | 人群/生活模拟：随机、分组、导航区域、路径规划、视觉替身。 |
| `worldLifeNavigation.ts` | 导航网格：道路、活动区裁剪、三角形汤、障碍、水面。 |
| `worldLifeNavTiles.ts` | 导航分块缓存：内容哈希、持久化、增量重算、预建。 |
| `riggedPerson.ts` | 内置骨骼人物：骨骼、网格、动作片段、脚底绑定。 |
| `skeletalMotion.ts` | 骨骼动作播放：关键帧、骨名映射、循环、恢复。 |
| `skeletalMotionReview.ts` | 骨骼动作检查：脚底/关节/时长。 |
| `motionPresets.ts` | 动作预设：待机、走路、跑、坐、跪、倒地、手势。 |
| `capsuleRig.ts` | 胶囊人骨架：头/身/腿三段、姿态、步态。 |
| `capsulePoses.ts` | 胶囊人姿态过渡：坐/蹲/跪/倒地/手势。 |
| `characterAnimations.ts` | 骨骼动画库：镜像、片段时间、克隆。 |

### 3.7 环境

| 文件 | 职责 |
| --- | --- |
| `worldTime.ts` | 场景时间：本地日期、UTC、太阳/月亮、日出日落、推进。 |
| `worldTimePanel.vue` | 时间面板：小时/日期/季节/城市/经纬度/速度。 |
| `worldWeather.ts` | 天气：图层强度、风场、环境光/雾/云/雨雪、时段。 |
| `worldAtmosphere.ts` | 大气粒子：雨/雪/冰雹/尘埃/极光/闪电。 |
| `worldCelestials.ts` | 天体：太阳/月亮/星空/云层。 |
| `weatherModel.ts` | 天气图层键与归一化强度。 |
| `objectWeather.ts` | 物体天气：风摆、湿润、积雪、材质着色器。 |

### 3.8 导出

| 文件 | 方法 | 说明 |
| --- | --- | --- |
| `exportRender.ts` | `captureOverview`、`captureFourViews`、`countVideoFrames`、`renderProgramVideos` | 场景缩略图、四视图、成片帧数、预演视频渲染；字幕折行、黑场跳过、广角回退。 |
| `exportBundle.ts` | `exportItemKeys`、`exportItemInfo`、`defaultExportPicks`、`exportEta`、`encodeCanvas`、`createZip`、`composeImageGrid` | 导出项、预计时间、Canvas 编码、ZIP、分镜图拼版。 |
| `previsVideo.ts` | `createPrevisRecorder`、`muxMp4`、`muxWebm` | WebCodecs 录制与 MP4/WebM 封装（moov 前置、B 帧 ctts）。 |
| `shotList.ts` | `lineOverrun`、`castInFrame`、`describeShotSize`、`describeMovement`、`describeShotPrompt`、`createEdl`、`createShotListCsv`、`createShotListHtml`、`createFloorPlanSvg` | 镜头表：台词超时、出镜统计、景别/运动描述、EDL/CSV/HTML/平面图。 |
| `shotCoverage.ts` | `createShotCoverage`、`estimateLineSeconds`、`extractSpeakers`、`splitScenes`、`parseDialogue`、`createDialogueCoverage`、`applySceneCoverage`、`createGroupCoverage`、`parseStageMove` | 自动分镜：按剧情/对白/走位生成机位与镜头段，保证不越轴、不穿墙。 |

导出目标：

- **画布**：在节点右侧创建图片/视频/文本节点，按镜头排列。
- **素材库**：写入全局素材库目录。
- **下载**：打包 ZIP。

### 3.9 AI 与工具

| 文件 | 职责 |
| --- | --- |
| `holodeckAgent.ts`（1429 行） | 内置 Agent 的草稿/工具协议：场景读写、批量摆件、街道布局、布景模板、人物、动作、分镜、检查；`createHolodeckDraft`、`createHolodeckPrompt`、`holodeckSchemas`。 |
| `singleAgent.ts`（567 行） | 与宿主 Agent 的桥：列出宿主工具、回答提问、交接提示、运行建模 Agent、发布图片。 |
| `agentHost.ts` | 宿主 Agent 上下文：工作区文本、技能列表、技能指令解析。 |
| `agentSessions.ts` | 内置 Agent 会话：上下文预算、压缩、持久化、恢复、裁剪。 |
| `agentConversation.ts` | Agent 消息文本、工具状态标签、时长、回复流。 |
| `agentConversation.vue` + `agentConversation/*` | 内置 Agent 对话 UI（12 个文件）。 |
| `aiScene.ts` | AI 场景草稿：增删改物体、批量、选择、锚点、模型预算、提示词。 |
| `aiPlacement.ts` | AI 摆放：笔刷能力、散布素材、画笔路径。 |
| `aiTerrain.ts` | AI 地形：读取/编辑高度、表面、水位。 |
| `aiModelParts.ts` | AI 修改模型部件：读取/局部替换，保留来源元数据。 |
| `setDressing.ts` | 布景摆放：朝向检测、占地、碰撞、种子随机、摆放器、人群、替换。 |
| `setTemplates.ts` | 整套影视景模板：现代审讯室、法庭、古街、夜戏街景等；复用 AI 工具逐步搭建。 |
| `streetLayout.ts` | 街道布局：两侧建筑、摊位、路灯、牌坊、折点转角。 |
| `stageDirector.ts` | 舞台导演：名字指代、动作词、走位/座位/视线规划。 |
| `stageRouting.ts` | 判断请求是“搭景/改物件”还是“分镜/镜头”。 |
| `stageSeats.ts` | 座位检测：表面探测、视线、占用、靠背。 |
| `stageShots.ts` | 镜头规划：景别/角度/运镜/节奏、表演覆盖、镜头整理。 |
| `editorEvents.ts` | 编辑器事件目录（供 Agent 直接调用）：打开/保存/撤销/选中/物体/素材/布景/时间天气/播放/机位/演绎/分镜/导出。 |
| `sceneObservation.ts` | 场景观察：真实摆放检查、穿插/悬空、动线可达性。 |
| `sceneMerge.ts` | 三方合并：基线/用户/Agent，按 id 与字段合并，避免覆盖用户操作。 |
| `toolArgs.ts` | 工具参数校验错误格式化。 |

## 4. 核心文件逐文件说明

> 下表覆盖 `src/` 根目录全部 125 个文件；`master*` 四个素材目录见 09a–09d，`agentConversation/` 见 4.1。

| 文件 | 行数 | 主要导出/方法 | 说明 |
| --- | ---: | --- | --- |
| `index.vue` | 985 | 见 3.1 | 节点入口、场景读写、模型加载、导出到画布、独立项目。 |
| `sceneStudio.vue` | 6173 | 见 3.2 | 场景编辑器总装。 |
| `sceneViewport.ts` | 4960 | 见 3.3 | Three 视口与场景运行时。 |
| `sceneDocument.ts` | 172 | `primitiveShapes`、`assetThemes`、`assetStates`、`assetItemTypes`、`assetBlueprintPacks`、`defaultAtmosphere`、`sharesSceneContent`、`createSceneDocument`、`createSceneObject`、`getObjectGravityEnabled` | 场景文档类型与工厂。 |
| `sceneValidation.ts` | 236 | `sceneViewSchema`、`sceneAtmosphereSchema`、`sceneLightingSchema`、`sceneTimeSchema`、`sceneWeatherLayersSchema`、`sceneWeatherLayersPatchSchema`、`parseSceneDocument` | 场景 Zod 校验与缓存。 |
| `sceneCameras.ts` | 307 | `createSceneCameras` 等 | 机位视锥、路径、锚点、拾取、释放。 |
| `sceneMerge.ts` | 136 | `sameValue`、`mergeSceneEdits`、`agentTouchedObjectIds` | 三方合并与 Agent 触碰识别。 |
| `sceneObservation.ts` | 113 | `createSceneObserver`、`inspectLifeScene`、`observeScene` | 场景观察与检查。 |
| `sceneResources.ts` | 44 | `retainMeshGeometry`、`disposeObject` | 几何引用计数与对象释放。 |
| `sceneCollision.ts` | 524 | `createCollisionShape`、`measureCollisionBounds`、`transformCollisionShape`、`intersectsCollision`、`translateCollisionBody`、`sweepCollision`、`getCollisionLift`、`createCollisionIndex` | 碰撞：连通块拆盒、内容哈希、扫描、抬升。 |
| `sceneAssetsPanel.vue` | 99 | `select`、`groupSelected`、`toggleGroup`、`setGroupInput`、`beginRename`、`finishRename`、`cancelRename` | 场景物体/分组面板。 |
| `sceneBrushAssets.ts` | 840 | `treeBrushAssets`、`resolveBrushTree`、`createPathBrushAsset`、`createPathBrushObject`、`createLineBrushAsset`、`wallBrushStyles`、`pavingBrushStyles` | 画笔素材：树、墙、道路、铺装、拱门、水晶。 |
| `sceneBrushPanel.vue` | 198 | `openAssetSelection`、`toggleDraftAsset`、`cancelAssetSelection`、`applyAssetSelection`、`chooseMode`、`removeAsset`、`chooseAsset`、`changeDensity`、`changeNumber`、`togglePainting` | 画笔面板。 |
| `sceneBrushStroke.ts` | 542 | `createSceneBrushStroke` 等 | 笔刷落笔、预览、模板、采样。 |
| `cameraDocument.ts` | 749 | 见 3.4 | 相机/镜头的数学与数据。 |
| `cameraAnchorEditor.vue` | 45 | `changeHeight` | 相机锚点高度编辑。 |
| `cameraKeyEditor.vue` | 67 | `clampSlider`、`change` | 镜头关键点编辑。 |
| `cameraViewfinder.vue` | 689 | `setFocal`、`beginWindowDrag`、`push`、`beginGesture`、`setGimbal`、`setFeel` 等 | 取景窗：拖动/缩放/手势/焦距/云台/手持/字幕。 |
| `capsulePoses.ts` | 81 | `capsuleTransition`、`capsuleGesture`、`capsuleHold` | 胶囊人姿态过渡。 |
| `capsuleRig.ts` | 64 | `capsuleRigName`、`capsuleJointNames`、`capsuleHipHeight`、`findCapsuleRigs`、`resetCapsuleRig`、`poseCapsuleRig`、`gaitCapsuleRig` | 胶囊人骨架与步态。 |
| `characterAnimations.ts` | 52 | `characterAnimationCatalog`、`getCharacterAnimation`、`createCharacterAnimationClips` | 骨骼动画库。 |
| `riggedPerson.ts` | 272 | `createRiggedPerson` | 内置骨骼人物与动作。 |
| `skeletalMotion.ts` | 188 | `personBoneNames`、`skeletalMotionSchema`、`createSkeletalMotionPlayer` | 骨骼动作关键帧播放。 |
| `skeletalMotionReview.ts` | 102 | `reviewSkeletalMotion` | 动作检查。 |
| `motionPresets.ts` | 143 | `motionPresets`、`findMotionPreset` | 动作预设。 |
| `modelGeometry.ts` | 214 | `modelSchema`、`modelPartBatches`、`createModelGroup`、`renderModel` | 程序化模型几何：部件、三角预算、批次、渲染。 |
| `gltfModelLoader.ts` | 52 | `parseGltfModel` | GLB/glTF 解析：内嵌资源、Specular-Glossiness 转换、取消。 |
| `assetCatalog.ts` | 212 | `catalogAssets`、`matchesSearchToken`、`getAssetSearchText`、`matchesAssetTheme`、`matchesAssetFilters`、`getAssetDerivatives`、`hasAssetDerivatives`、`isCatalogDerivative`、`countAssetDerivatives` | 素材目录：搜索、筛选、衍生（款式/状态）、计数。 |
| `assetCatalogSources.ts` | 16 | `assetPacks`、`sourceAssets`、`sourceAssetsById` | 素材来源注册与建筑细化。 |
| `assetLibrary.ts` | 326 | `builtinAssets`、`isAssetModelUrl`、`getObjaverseUid`、`loadOnlineAssets`、`validateModel`、`downloadAsset` | 内置/在线素材、模型校验、下载。 |
| `assetMetadata.ts` | 43 | `isVegetationAsset`、`getAssetItemType`、`getAssetPlacementScale` | 素材类型与放置缩放。 |
| `assetModelParts.ts` | 56 | `tubeSegments`、`createTubeGeometry`、`part`、`asset`、`ring`、`pitchedRoof`、`beam`、`crystal` | 模型部件工厂与常用形体。 |
| `assetModelResolver.ts` | 40 | `resolveAssetModel` | 按资产解析模型（程序化/GLB/AI/Kiln）。 |
| `assetPreview.ts` | 340 | `getAssetPreviewKey`、`getAssetPreview` | 缩略图渲染：缓存、并发、下载名额、着色器编译、释放。 |
| `assetShelf.vue` | 371 | `rememberAsset`、`tier`、`matchesMetadata`、`toggleDerivatives`、`changeAssetPage`、`startAssetDrag`、`moveAssetDrag`、`finishAssetDrag`、`addAsset`、`importAsset`、`updateColumns` | 素材架：分类/搜索/衍生/分页/拖入场景/导入。 |
| `assetStateVariants.ts` | 402 | `createAssetStateVariant`、`createAssetStateVariants` | 状态变体：老旧/破损/废弃的程序化改模。 |
| `assetThumbnail.vue` | 107 | `loadPreview`、`previewFailed`、`cancelPreview` | 素材缩略图。 |
| `architectureCatalog.ts` | 49 | `createArchitectureModel`、`architectureAssets` | 建筑目录：按设计编号生成，细化门窗/线脚/屋面。 |
| `architectureCivicModels.ts` | 70 | `housingPrograms`、`publicPrograms`、`commercialPrograms`、`createHousingArchitecture`、`createPublicArchitecture`、`createCommercialArchitecture` | 住宅/公共/商业建筑体量。 |
| `architectureGardenModels.ts` | 83 | `gardenPrograms`、`speculativePrograms`、`createGardenArchitecture`、`createSpeculativeArchitecture` | 园林/概念建筑。 |
| `architectureIndustrialModels.ts` | 63 | `industrialPrograms`、`transitPrograms`、`createIndustrialArchitecture`、`createTransitArchitecture` | 工业/交通建筑。 |
| `architectureStructures.ts` | 83 | `architectureLayoutNames`、`createArchitecturePlan`、`architectureBox`、`architectureRound`、`architectureBlock`、`architectureLink`、`architectureFoundation` | 建筑平面/体量/连接/基础。 |
| `civicAssets.ts` | 601 | `civicAssets` | 欧式/现代城市建筑与陈设。 |
| `easternAssets.ts` | 388 | `easternAssets` | 中式/日式建筑、家具、车船、器物。 |
| `fantasyAssets.ts` | 664 | `fantasyAssets` | 奇幻建筑与陈设。 |
| `industrialStyleAssets.ts` | 538 | `industrialStyleAssets` | 蒸汽朋克/赛博朋克。 |
| `themedAssets.ts` | 346 | `themedAssets` | 跨题材标志性物件（牌坊、石灯、塔、鸟居等）。 |
| `wastelandAssets.ts` | 309 | `wastelandAssets` | 废土建筑、载具、设施。 |
| `worldAssets.ts` | 231 | `worldAssets` | 世界通用建筑/道具/自然。 |
| `localAssetCatalog.ts` | 38 | `localAssets`、`getLocalAssetDerivatives`、`createLocalAssetModel` | 本地资产。 |
| `parametricAssetModel.ts` | 209 | `createParametricAssetModel` | 参数化模型（盒/圆柱等）。 |
| `natureCatalog.ts` | 46 | `createNatureModel`、`natureAssets` | 自然目录（83 父项 + 款式）。 |
| `natureCreatures.ts` | 60 | `creatureBodies`、`creatureLimbs`、`creatureHeads`、`createNatureCreature` | 动物构件。 |
| `natureLandforms.ts` | 111 | `rockLayouts`、`rockForms`、`coralForms`、`landscapeForms`、`specialLandforms`、`createNatureRocks`、`createNatureCoral`、`createNatureLandscape`、`createNatureSpecial` | 岩石/珊瑚/地貌。 |
| `natureParts.ts` | 107 | `lobe`、`leaf`、`needle`、`combineMeshes`、`cap`、`groundParts`、`basalLeaves`、`groundStones` | 自然形体构件。 |
| `naturePlants.ts` | 116 | `treeBodies`、`treeCrowns`、`flowerForms`、`cactusForms`、`mushroomForms`、`mushroomStems`、`createNatureTree`、`createNatureFlowers`、`createNatureCactus`、`createNatureMushrooms` | 树/花/仙人掌/蘑菇。 |
| `objectCatalog.ts` | 47 | `objectAssets`、`createObjectModel` | 器物目录（200 父项 + 7800 子项）。 |
| `objectModelParts.ts` | 72 | `objectColors`、`objectCode`、`objectBox`、`objectCylinder`、`objectBeam`、`objectGrid`、`objectFrame`、`objectPanel`、`finishObjectModel` | 器物构件与承力骨架。 |
| `objectArcane.ts` | 33 | `arcaneNames`、`createArcane` | 神秘器物。 |
| `objectCivic.ts` | 31 | `civicNames`、`createCivic` | 城市器物。 |
| `objectElectronics.ts` | 38 | `electronicsNames`、`createElectronics` | 电子设备。 |
| `objectFurniture.ts` | 52 | `furnitureNames`、`createFurniture` | 家具。 |
| `objectIndustrial.ts` | 36 | `industrialNames`、`createIndustrial` | 工业器物。 |
| `objectLighting.ts` | 54 | `lightingNames`、`createLighting` | 灯具。 |
| `objectTools.ts` | 41 | `toolNames`、`createTools` | 工具。 |
| `objectTransport.ts` | 67 | `transportNames`、`createTransport` | 器物类交通。 |
| `objectVessels.ts` | 45 | `vesselNames`、`createVessels` | 器皿。 |
| `objectWeapons.ts` | 48 | `weaponNames`、`createWeapons` | 武器。 |
| `objectWeather.ts` | 216 | `createObjectWeather` | 物体天气响应（风/湿/雪）。 |
| `lifeDocument.ts` | 159 | `navigationSchema`、`lifeAnchorSchema`、`lifeActivitySchema`、`lifePlanSchema`、`lifeGroupSchema`、`lifeScenarioSchema`、`sceneLifeSettingsSchema`、`sceneLifeSchema`、`lifePatchSchema`、`getLifeGroups`、`getSceneLife` | 演绎数据与校验。 |
| `lifeObjectVisual.ts` | 170 | `createLifeObject` | 演绎替身/胶囊人视觉。 |
| `lifePanel.vue` | 369 | `trackName`、`trackSpeed`、`trackEnabled`、`eventAt`、`save`、`changeTrack`、`changeClip`、`changeClipNumber`、`changeClipName`、`triggerLabel`、`addEffect` | 演绎面板。 |
| `lifePlanning.ts` | 145 | `buildLifePlanningContext` | 演绎规划上下文。 |
| `performanceDocument.ts` | 301 | `performancePointSchema`、`performanceEventSchema`、`performanceTrackSchema`、`performanceToolTrackSchema`、`performanceAnimationTrackSchema`、`performanceTracksSchema`、`storedPerformanceTracksSchema`、`getPerformanceEventDuration`、`getPerformanceSegmentLength`、`maxRehearsalTracks`、`getPerformanceDefaultSpeed`、`getPerformanceSegmentDuration`、`getPerformancePointArrival`、`validatePerformanceReferences`、`getPerformanceObjectIds`、`getPerformanceSubjectIds`、`getPerformanceTracks`、`mergePerformanceTracks`、`compilePerformanceTracks`、`insertPerformancePoint` | 演绎轨道数据。 |
| `performanceClips.ts` | 434 | `performanceEffectClipSchema`、`performanceClipSchema`、`getPerformanceClipDuration`、`getPerformanceClipSourceTime`、`splitPerformanceClip`、`disableDependentPerformanceClips`、`getPerformanceClips`、`getPerformancePointOffsets`、`materializePerformanceTrack`、`getClipRoute`、`moveClipRoutePoint`、`removeClipRoutePoint`、`insertClipRoutePoint`、`findClipRoutePoint`、`insertClipRouteSegmentPoint`、`getClipRouteTiming`、`setClipRouteArrival`、`setClipRouteSpeed`、`setClipRouteDwell`、`setClipRouteEventText`、`setClipRouteFollowLine` | 片段与路径点编辑。 |
| `performanceTimeline.vue` | 1326 | 见 3.6 | 时间轴。 |
| `performancePointEditor.vue` | 192 | 见 3.6 | 路径点编辑器。 |
| `performanceOverlay.ts` | 639 | `matchWalkSegments`、`performanceColor`、`createPerformanceOverlay` | 3D 动线叠加。 |
| `performanceEffects.ts` | 316 | `getPerformanceEffectParts`、`createPerformanceEffects` | 演绎特效。 |
| `performanceRehearsal.ts` | 314 | `rehearsePerformance` | 离屏预演。 |
| `worldObjectAnimation.ts` | 446 | `createWorldObjectAnimation` | 物体动画。 |
| `worldLife.ts` | 2468 | `createWorldLife` | 人群/生活模拟。 |
| `worldLifeNavigation.ts` | 420 | `buildLifeRoads`、`lifeRoadPoint`、`invalidateLifeNavigationGeometry`、`isLifeBodyMovementClear`、`buildLifeNavMesh` | 导航网格。 |
| `worldLifeNavTiles.ts` | 355 | `navTileStats`、`generateCachedNavMesh`、`yieldToMain`、`collectMissingNavTiles`、`buildNavTiles`、`prebuildNavTiles` | 导航分块缓存。 |
| `solidProbe.ts` | 33 | `insideSolid` | 实心检测。 |
| `supportRaycast.ts` | 164 | `intersectSupportObjects` | 加速支撑射线检测。 |
| `staticMergedProxy.ts` | 130 | `createMergedProxy`、`disposeMergedProxy` | 静态合并代理。 |
| `staticSceneBatches.ts` | 254 | `createStaticSceneBatches` | 同款实例批次。 |
| `worldTime.ts` | 119 | `getSceneTime`、`advanceSceneTime`、`getSunTimes`、`getCelestialState` | 时间/太阳/月亮。 |
| `worldTimePanel.vue` | 166 | `formatHour`、`setHour`、`changeClock`、`useComputerTime`、`previewNumber`、`commitEdit`、`update`、`cityOffset`、`updateDate`、`changeSeason`、`changeDate`、`changeCity` | 时间面板。 |
| `worldWeather.ts` | 540 | `getWeatherEnvironment`、`getWeatherHour`、`getWeatherLighting`、`createWorldWeather` | 天气与光照。 |
| `worldAtmosphere.ts` | 278 | `createWorldAtmosphere` | 大气粒子。 |
| `worldCelestials.ts` | 255 | `createWorldCelestials` | 天体。 |
| `weatherModel.ts` | 23 | `weatherLayerKeys`、`getWeatherLayers`、`getWeatherStrengths` | 天气图层。 |
| `terrainModel.ts` | 417 | `terrainWaterColor`、`worldSizeLimits`、`createTerrain`、`getTerrainTreePosition`、`resizeTerrain`、`getTerrainHeight`、`getTerrainWaterLevel`、`resizeTerrainWaterColors`、`reconcileTerrainWater`、`paintTerrain` | 地形高度场。 |
| `terrainSurface.ts` | 756 | `createTerrainSurface` | 地形网格/水面/草木。 |
| `terrainMaterial.ts` | 767 | `createTerrainMaterial` | 地形材质。 |
| `terrainPaint.ts` | 212 | `terrainPaintMaxEncodedLength`、`validateTerrainPaint`、`getTerrainPaint`、`flushTerrainPaint`、`paintTerrainSurface`、`getTerrainPaintSample`、`resizeTerrainPaint` | 地表画笔。 |
| `terrainSurfaces.ts` | 84 | `terrainSurfaceOptions`、`terrainSurfaceMaxId`、`getTerrainSurfaceId` | 表面类型。 |
| `exportRender.ts` | 207 | `previsFps`、`captureOverview`、`captureFourViews`、`countVideoFrames`、`renderProgramVideos` | 导出渲染。 |
| `exportBundle.ts` | 125 | 见 3.8 | 导出包。 |
| `previsVideo.ts` | 160 | 见 3.8 | 视频编码/封装。 |
| `shotList.ts` | 218 | 见 3.8 | 镜头表。 |
| `shotCoverage.ts` | 708 | 见 3.8 | 自动分镜。 |
| `setDressing.ts` | 596 | `detectModelFront`、`measureAssetFootprint`、`faceRotation`、`rectFor`、`rectsOverlap`、`createOccupancy`、`seededRandom`、`createPlacer`、`arrangeAssetsSchema`、`arrangeSceneAssets`、`placeCrowdSchema`、`scatterCrowd`、`placeSceneCrowd`、`replaceObjectsAsset` | 摆件/人群/朝向/避让。 |
| `setTemplates.ts` | 991 | `setTemplates`、`runSetTemplate`、`groupSetObjects`、`getSetTemplateAssets`、`getWorldHalf`、`findSetTemplateSpot`、`buildSetTemplate`、`matchSetTemplate` | 整套影视景模板。 |
| `streetLayout.ts` | 174 | `layoutStreetSchema`、`layoutSceneStreet` | 街道布局。 |
| `stageDirector.ts` | 1188 | `isPersonShape`、`isStageActor`、`stageLabels`、`resolveStageRef`、`stageVerbNames`、`matchStageVerb`、`describeStage`、`planStageActs`、`diagnoseWalk` | 舞台调度。 |
| `stageRouting.ts` | 26 | `isStageOnlyRequest`、`needsAdvancedStage` | 请求分类。 |
| `stageSeats.ts` | 221 | `footprintOf`、`createSurfaceProbe`、`findRaySeats`、`probeBlocked`、`createSightProbe`、`surfaceProbeFor`、`sightProbeFor` | 座位/视线。 |
| `stageShots.ts` | 486 | `parseShotSize`、`parseShotAngle`、`parseShotMove`、`parseFilmFormat`、`parsePace`、`stagePoseAt`、`performanceBeats`、`planPerformanceCoverage`、`tidyShotOverlaps`、`cameraClear`、`planExplicitShots`、`editProgramShots` | 镜头规划。 |
| `holodeckAgent.ts` | 1429 | `isLifeCastAsset`、`holodeckSchemas`、`createHolodeckDraft`、`createHolodeckPrompt` | 内置 Agent 草稿/工具协议。 |
| `singleAgent.ts` | 567 | `readHostToolNames`、`answerAgentQuestion`、`handoffPrompt`、`lowerThinking`、`runHolodeckAgent` | 宿主 Agent 桥。 |
| `agentHost.ts` | 99 | `hostReplyStyle`、`hostAgentContext`、`listHostSkills`、`parseSkillCommand`、`skillInstruction` | 宿主上下文/技能。 |
| `agentSessions.ts` | 244 | `contextBudgetTokens`、`maxSessions`、`maxSessionMessages`、`createAgentSession`、`agentSessionName`、`estimateTokens`、`pendingMessages`、`sessionContextTokens`、`compactableMessages`、`autoCompactableMessages`、`sessionHistory`、`compactionSystemPrompt`、`compactionPrompt`、`applyCompaction`、`trimSession`、`storeAgentSessions`、`restoreAgentSessions` | 内置 Agent 会话与压缩。 |
| `agentConversation.ts` | 151 | `agentToolStatusLabels`、`formatAgentDuration`、`agentMessageText`、`createReplyStream` | 对话文本/状态/回复流。 |
| `agentConversation.vue` | 93 | `closeSummary` | 对话面板外壳。 |
| `aiScene.ts` | 356 | `sceneToolNames`、`setRecipesInstruction`、`setDressingInstruction`、`streetLayoutInstruction`、`defaultHumanInstruction`、`localEditInstruction`、`heightFromPosition`、`snapshotSceneAnchor`、`createAiSceneDraft`、`createAiScenePrompt` | AI 场景草稿/工具/提示词。 |
| `aiPlacement.ts` | 157 | `getObjectBrushCapabilities`、`scatterAssetsSchema`、`scatterSceneAssets`、`createBrushPathSchema`、`createSceneBrushPath` | AI 摆放/笔刷。 |
| `aiTerrain.ts` | 206 | `readTerrainSchema`、`editTerrainSchema`、`readTerrain`、`editSceneTerrain` | AI 地形。 |
| `aiModelParts.ts` | 102 | `readModelPartsSchema`、`updateModelPartsSchema`、`readModelParts`、`patchModelParts` | AI 模型部件。 |
| `editorEvents.ts` | 264 | `editorEvents`、`nodeLevelEvents`、`summarizeScene` | 编辑器事件目录。 |
| `toolArgs.ts` | 24 | `describeToolArgsError`、`parseToolArgs` | 工具参数错误。 |
| `sameJson.ts` | 44 | `sameJson`、`sameSceneContent` | 快速 JSON 深比较。 |
| `roofRegistry.ts` | 21 | `roofSpecs`、`pitchedRoofs`、`slopeRoofs`、`profileBodies`、`wallSpecs`、`mergedWalls` | 屋顶/墙体登记表。 |

### 4.1 `agentConversation/` 子目录

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `agentContextUsage.vue` | — | 上下文用量环。 |
| `agentMarkdown.vue` | `sanitize(html)` | Agent Markdown 渲染（marked + DOMPurify）。 |
| `agentMenu.vue` | `closeHistory`、`selectConversation`、`editName`、`saveName`、`renameHistory` | 会话历史菜单。 |
| `agentMessageItem.vue` | `copyMessage` | 单条消息。 |
| `agentModelPicker.vue` | `select`、`open` | 模型选择。 |
| `agentPromptMenu.vue` | `handleKeydown` | 提示词/技能菜单。 |
| `agentQuestionCard.vue` | `submit(skip)` | 提问卡片（表单值）。 |
| `agentThinking.vue` | `syncOpen` | 思考折叠。 |
| `agentToolCall.vue` | `format`、`copy`、`syncOpen` | 工具调用卡片。 |
| `agentViews.vue` | — | 视图切换。 |
| `useAgentFollow.ts` | `useAgentFollow` | 自动跟随滚动。 |
| `useClipboard.ts` | `copyText` | 复制文本。 |

## 5. 素材体系

### 5.1 目录组织

- `masterArchitecture/`：459 个文件，约 2771 条建筑/工程条目。
- `masterNature/`：243 个文件，1335 条自然/生物条目。
- `masterObjects/`：171 个文件，3735 条器物条目。
- `masterTransport/`：197 个文件，751 条交通/载具条目。
- `civicAssets`、`easternAssets`、`fantasyAssets`、`industrialStyleAssets`、`themedAssets`、`wastelandAssets`、`worldAssets`：早期/主题素材包。

每个素材文件导出设计数组，`catalog.ts` 汇总为 `architectureAssets`、`natureAssets`、`objectAssets`、`transportAssets`；运行时按索引/ID 构建模型，不预生成全部几何。

### 5.2 素材状态与派生

- `assetStates`：原始/老旧/破损/废弃。
- `assetStateVariants.ts` 程序化改模：缺口、裂纹、倾斜、碎片、屋顶破洞、烧毁外壳。
- `assetCatalog.ts` 把同一父项下的款式/状态作为衍生，不计入主素材数量；展开时才构建。

### 5.3 素材来源

| 来源 | 字段 | 说明 |
| --- | --- | --- |
| 程序化 | `blueprint` / `model` | 由目录生成，无需下载。 |
| 在线 GLB | `url`、`sha256`、`author`、`licenseUrl` | 首次使用下载并校验。 |
| 本地/导入 | `path` | 工作区文件。 |
| AI/Kiln | `kiln` | 工具生成的 GLB，保留程序修订/交付记录。 |
| 基础几何 | `shape` | box/sphere/cylinder/person/riggedPerson/backdrop 等。 |

## 6. 保存、加载与导出流程

### 6.1 保存

1. 场景编辑器提交新文档 → `v-model:document`。
2. `index.vue` 防抖 `scheduleSceneWrite`，序列化 `scene.json`。
3. 保存前等待上一次写盘；切换项目时使用开始时的工作区快照。
4. 宿主保存/删除/复制节点前调用 `flushSceneWrite`。
5. 关闭编辑器时自动保存；Ctrl+S 立即保存。

### 6.2 加载

1. 读取 `assets/<节点ID>/scene.json`。
2. `parseSceneDocument` 校验并迁移缺失字段。
3. 视口按需加载模型（程序化/GLB/Kiln），计算包围盒/落地。
4. 载入导航网格/碰撞缓存；演绎预演按需构建。

### 6.3 导出

1. 选择导出项：场景缩略图、分镜图、四视图、预演小样、镜头表、分镜脚本。
2. 选择画质（720p/1080p）、目标（画布/素材库/下载）。
3. `exportRender` 逐镜渲染帧/视频；`previsVideo` 编码 MP4/WebM。
4. `exportBundle` 生成 ZIP/拼版/预计时间。
5. 导出到画布时在节点右侧创建图片/视频/文本节点；导出到素材库时写入工作区。

## 7. 性能与正确性约束

1. **不把场景塞进画布 JSON**：场景可能内联 AI 模型顶点，几十 MB；画布只存路径。
2. **按需构建**：素材目录只登记描述/闭包；几何在拖入/导出时构建。
3. **合并渲染**：静态同款批次、合并代理、实例化；编辑/拖动/演绎中的对象保留原件。
4. **导航分块缓存**：按三角形内容哈希缓存，场景局部变化只重算受影响块。
5. **碰撞拆盒**：按连通块/三角形拆分，避免整屋一个包围盒导致“屋里撞墙”。
6. **帧率无关**：演绎/相机/动画按时间采样，不按帧计数。
7. **取消与释放**：加载、导出、预演、AI 请求都支持 AbortSignal；释放几何/材质/纹理/Blob URL。
8. **三方合并**：Agent 编辑与用户编辑按 id/字段合并，用户正在改的内容优先；不把用户删除的物体带回来。
9. **AI 草稿**：大改动先 `worldBegin` 草稿，校验/预览后再 `worldApply`；失败/取消不提交。
10. **导出内存**：视频逐帧编码、限制队列；大场景分批让出主线程。

## 8. 开发建议

- 新增素材优先在 `master*/` 对应文件追加设计项，不要新建巨型文件；运行素材目录生成脚本更新 09a–09d。
- 修改场景结构时同步 `sceneDocument.ts`、`sceneValidation.ts`、`sceneMerge.ts`、`editorEvents.ts` 和 AI 提示词。
- 修改相机/镜头时同步 `cameraDocument.ts`、`cameraViewfinder.vue`、`sceneCameras.ts`、`shotList.ts`、`shotCoverage.ts`。
- 修改演绎时同步 `lifeDocument.ts`、`performanceDocument.ts`、`performanceClips.ts`、`worldLife*.ts`、`performanceTimeline.vue`。
- 修改导出时同步 `exportRender.ts`、`exportBundle.ts`、`previsVideo.ts`、`shotList.ts` 和 `index.vue` 的画布节点创建。
- 修改 AI 工具时同步 `holodeckAgent.ts`、`aiScene.ts`、`aiPlacement.ts`、`aiTerrain.ts`、`editorEvents.ts`、`singleAgent.ts`。
- 运行 `bun run --cwd packages/plugins/nodes/trumanMap typecheck` 与 `bun run dev:plugins` 验证。
