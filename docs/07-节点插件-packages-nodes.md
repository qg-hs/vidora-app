# 07 节点插件 packages/plugins/nodes

> 本文覆盖除 `trumanMap` 外的全部内置节点。`trumanMap` 单独见《08 白模预演 TrumanMap》与四个素材目录。
>
> 所有节点通过 `@vidora/nodes-scaffold` 构建为 MF2 ESM，宿主共享 Vue、Vue Flow、Element Plus、Three、Pi 等运行时。

## 1. 节点一览

| 节点 | 包名 | 版本 | 作用 | 输入 → 输出 |
| --- | --- | --- | --- | --- |
| 文本节点 | `@vidora/node-text` | 1.0.1 | Markdown 编写、AI 生成正文；保存 `content.md` | 文本/图片/视频 → 字符串 |
| 图片节点 | `@vidora/node-image` | 1.0.1 | 展示图片，支持编辑、局部重绘、全景、打光、多角度、九宫格 | 文件/素材 → 图片 |
| 视频节点 | `@vidora/node-video` | 1.0.1 | 播放、截帧、拉片、重拍、处理 | 文件/素材 → 视频 |
| 音频节点 | `@vidora/node-audio` | 1.0.1 | 播放、裁剪、变速、波形 | 文件/素材 → 音频 |
| 图片生成节点 | `@vidora/node-image-generation` | 1.0.1 | 文生图/图生图，复用图片编辑 | 文本/图片 → 图片 |
| 视频生成节点 | `@vidora/node-video-generation` | 1.0.1 | 文生视频/图生视频/首尾帧/参考视频/重拍 | 文本/图片/视频/音频 → 视频 |
| 音频生成节点 | `@vidora/node-audio-generation` | 1.0.1 | 文本转语音/音效生成 | 文本/图片/音频 → 音频 |
| 逐帧拉片 | `@vidora/node-frame-analysis` | 1.0.1 | 本地镜头检测 + AI 分镜描述 | 视频 → 图片/视频/音频节点 |
| 3D 导演台 | `@vidora/node-director3d` | 1.0.1 | 三维人偶、动画、运镜、导出图片/视频 | 文本/图片/视频 → 图片/视频 |

## 2. 文本节点 `textNode`

> 路径：`packages/plugins/nodes/textNode/`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 389 | `saveText(value)`、`loadText(fromDisk?)`、`reloadText()`、`loadModels()`、`generateText()` | 节点主组件：Markdown 预览/编辑、自动保存 `content.md`、AI 提示词与模型选择、流式生成、冲突提示、卸载时保存已收到正文。 |
| `src/markdownContent.ts` | 106 | `resolveMarkdownPath`、`markdownDom`、`loadMarkdownImage` | Markdown 渲染：相对路径解析、HTML 代码保护、图片加载（工作区文件）。 |
| `src/markdownEditor.vue` | 134 | `destroyEditor`、`rebuild`、`run(action)`、`updateSource(event)`、`copyText` | 富文本编辑器弹窗：标题/加粗/斜体/列表/撤销/重做、同步节点输出、复制。 |
| `src/markdownExtensions.ts` | 123 | `resolveDocumentPath`、`parseMarkdownContent`、`markdownExtensions`、`serializeMarkdown` | TipTap 扩展与 Markdown 解析/序列化；兼容旧 HTML；保留图片原始 `src`。 |
| `src/markdownPreview.vue` | 110 | `clearPreview`、`openLink(event)` | Markdown 预览：图片共享缓存、外部链接确认。 |
| `vite.config.ts` | 9 | 默认导出 | 使用 `createNodeConfig` 构建。 |

## 3. 图片节点 `imageNode`

> 路径：`packages/plugins/nodes/imageNode/`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 274 | `resizeImage`、`openPanorama`、`openLighting`、`openMultiAngle`、`startEditor`、`createInpaint`、`uploadImage`、`selectAsset`、`setImageFile`、`showError`、`node:setImage` | 图片节点主组件：上传/素材选择、按比例显示、编辑入口、输出图片；`node:setImage` 供 Agent 导入工作区图片。 |
| `src/imageInpaint.ts` | 119 | `buildInpaintPrompt`、`buildInpaintRequest`、`useImageInpaint(generate?)` | 局部重绘：构造提示词/请求、遮罩与参考图、生成/恢复、读取图片。 |
| `src/imageLighting.ts` | 94 | `lightingPresets`、`readLightingSettings`、`getLightingPosition`、`getLightingDirection`、`buildLightingPrompt` | 打光设置：主光/轮廓光方位与高度、预设、提示词。 |
| `src/imageMultiAngle.ts` | 77 | `multiAnglePresets`、`multiAngleFocalLengths`、`readMultiAngleSettings`、`getMultiAngleShot`、`getMultiAngleCameraPosition`、`buildMultiAnglePrompt` | 多角度：机位方位/俯仰/距离、焦段、景别、提示词。 |
| `src/imagePanorama.ts` | 28 | `getPanoramaViews(mode, count, yaw, pitch)`、`buildPanoramaPrompt(mode)` | 全景/接图视角与提示词。 |
| `src/useImageVariationNode.ts` | 42 | `useImageVariationNode()` | 图片变体节点：复制父节点、比例/模型、生成变体。 |
| `src/usePanoramaCapture.ts` | 112 | `usePanoramaCapture(source?)`、`saveCapture(payload)` | 全景捕获：渲染 1/4/12 视角、保存为素材/节点。 |
| `src/components/imageEditor.vue` | 476 | `imageLoaded`、`start`、`getPoint`、`drawSegment`、`startStroke`、`moveStroke`、`finishStroke`、`cancelStroke`、`drawStroke`、`redraw`、`commitStroke`、`clear`、`undo`、`redo`、`commitText`、`handleTextKey`、`createCanvas`、`toFile`、`saveMark`、`createInpaint` | 图片编辑器：画笔/标记、撤销/重做、文字标注、导出、局部重绘。 |
| `src/components/imageGridSplit.vue` | 315 | `open(event)`、`readSize(event)`、`splitImage()` | 九宫格/网格切分：相邻整数边界，避免丢边/重复边缘像素。 |
| `src/components/imageInpaintPrompt.vue` | 61 | `confirmInpaint()` | 局部重绘提示词确认。 |
| `src/components/imageLighting.vue` | 192 | `setDirection`、`selectLight`、`selectPreset` | 打光面板：主光/轮廓光、方向、预设。 |
| `src/components/imageLightingStage.vue` | 443 | `project`、`render`、`scheduleRender`、`setDirection`、`startDrag`、`moveDrag`、`finishDrag`、`adjustDirection`、`loadImage`、`restoreContext` | 3D 打光舞台：在 Three 中拖动光源、实时预览、键盘调整、上下文恢复。 |
| `src/components/imageMultiAngle.vue` | 186 | `selectPreset`、`setParameter`、`reset` | 多角度面板：预设、方位/俯仰/距离。 |
| `src/components/imageMultiAngleStage.vue` | 398 | `project`、`render`、`scheduleRender`、`setDirection`、`startDrag`、`moveDrag`、`finishDrag`、`adjustCamera`、`loadImage`、`restoreContext` | 多角度 3D 取景舞台。 |
| `src/components/imagePanorama.vue` | 113 | `open`、`selectAction`、`close` | 全景操作菜单（生成/查看/保存）。 |
| `src/components/imagePanoramaPreview.vue` | 600 | `setCamera`、`render`、`renderView`、`scheduleRender`、`updateGeometry`、`loadImage`、`setView`、`resetView`、`resetCorrections`、`startDrag`、`moveDrag`、`finishDrag`、`zoomView`、`adjustView`、`capture`、`loseContext`、`restoreContext` | 全景预览：等距柱状/立方体贴图、视角拖动、缩放、校正、截图。 |
| `src/components/imageVariationGenerator.vue` | 133 | `nearestRatio`、`refreshModels`、`generate` | 图片变体生成器。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

## 4. 视频节点 `videoNode`

> 路径：`packages/plugins/nodes/videoNode/`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 224 | `resizeVideo`、`uploadVideo`、`selectAsset`、`setVideoFile`、`showError` | 视频节点主组件：上传/素材选择、播放器、输出视频。 |
| `src/videoProcessing.ts` | 88 | `processVideo(ffmpeg, source, options, signal?)`、`probeMedia`、`runCommand` | 视频处理：探测、裁剪/转码/提取，工作区路径限制。 |
| `src/components/videoPlayer.vue` | 431 | `enterFullscreen`、`formatTime`、`readMetadata`、`readPreview`、`mediaError`、`togglePlayback`、`seek`、`readVolume`、`setVolume`、`toggleMute`、`loadFrame`、`captureFrame` | 视频播放器：播放/进度/音量/全屏、首尾帧提取（独立解码，不打乱播放进度）。 |
| `src/components/videoActions.vue` | 570 | `refreshRetakeCapability`、`cancel`、`reset`、`open`、`createVideoChild`、`readDuration`、`formatTime`、`stopThumbnails`、`loadThumbnails`、`seekFrame`、`captureFrame`、`clearPreview`、`seekPreview`、`readTime`、`playSelection`、`setBoundary`、`beginDrag`、`moveDrag`、`endDrag`、`changeBoundary`、`seekTrack`、`run`、`process` | 视频操作：截帧、拉片、裁剪/重拍、缩略图时间轴、区间选择、生成子节点。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

## 5. 音频节点 `audioNode`

> 路径：`packages/plugins/nodes/audioNode/`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 204 | `uploadAudio`、`selectAsset`、`setAudioFile`、`showError` | 音频节点主组件。 |
| `src/audioProcessing.ts` | 88 | `processAudio(ffmpeg, source, options, signal?)`、`probeAudio`、`runCommand` | 音频处理：探测、裁剪、变速、转码。 |
| `src/audioWaveform.ts` | 20 | `getWaveformPeaks(channels, barCount)` | 多声道波形峰值计算。 |
| `src/components/audioPlayer.vue` | 324 | `formatTime`、`readDuration`、`readMetadata`、`isCurrent`、`readPreview`、`readTime`、`updateProgress`、`startProgress`、`stopProgress`、`togglePlayback`、`seek`、`seekTo`、`pause`、`readVolume`、`setVolume`、`toggleMute`、`mediaError` | 音频播放器：进度、音量、静音、错误、资源释放。 |
| `src/components/audioActions.vue` | 183 | `cancel`、`close`、`reset`、`open`、`cancelAndWait`、`run`、`process` | 音频操作：裁剪、变速、生成子节点。 |
| `src/components/audioClipEditor.vue` | 277 | `formatTime`、`pause`、`readDuration`、`snapshot`、`applyState`、`commit`、`undo`、`redo`、`handleKeydown`、`selectSegment`、`seekTimeline`、`seekCursor`、`seekAt`、`seekPlayer`、`splitSegment`、`mergeSegment`、`removeSegment`、`startPlayback`、`updatePlayback` | 音频裁剪编辑器：多段、分割/合并/删除、播放头、撤销/重做、键盘。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

## 6. 图片生成节点 `imageGenerationNode`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 704 | `refreshProviderModels`、`replaceOutput`、`loadModels`、`selectModel`、`confirmInpaint`、`startGeneration`、`resizeImage`、`openPanorama`、`openLighting`、`openMultiAngle`、`startEditor`、`getConfig`、`setImage`、`setReference`、`setReferences` | 图片生成：模型/比例/尺寸、参考图、提示词、生成/停止、局部重绘、全景/打光/多角度入口、结果输出；`node:setImage` 设置输出，`node:setReference` / `node:setReferences` 导入单张或多张参考图并连接图片素材节点。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

依赖 `@vidora/node-image` 的编辑组件与 `@vidora/node-shared` 的模型表单。

提交图片生成时，按当前入边顺序将富文本引用的稳定 ID 解析为 `{{ref N}}`，不依赖提示词编辑器是否挂载或纯文本缓存是否已刷新；没有富文本时使用普通提示词。失效素材仍在提交前拦截，镜头绑定校验不变。

## 7. 视频生成节点 `videoGenerationNode`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 678 | `setRetakeRange`、`acceptRetakeSource`、`getMatchingModes`、`getDurations`、`getResolutions`、`getGenerationPrompt`、`getGenerationInput`、`refreshProviderModels`、`replaceOutput`、`loadModels`、`selectModel`、`startGeneration`、`resizeVideo`、`getConfig` | 视频生成：模型/模式（文生、单图、首尾帧、参考）、时长/分辨率/比例/音频、参考顺序、重拍、生成/停止、结果输出。 |
| `src/components/generationSettings.vue` | 156 | `resolutionsFor`、`ratioStyle` | 生成设置：模式、时长、分辨率、比例、音频。 |
| `src/components/retakePanel.vue` | 144 | `readDuration`、`updateTime`、`previewSelection`、`stopAtEnd` | 视频重拍：起止时间选择、预览、应用。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

## 8. 音频生成节点 `audioGenerationNode`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 416 | `referencesAllowed`、`refreshProviderModels`、`loadModels`、`selectModel`、`startGeneration`、`replaceOutput`、`getConfig` | 音频生成：文本/参考图/参考音频（图片与音频互斥）、语言/采样率/格式、生成/停止、输出。 |
| `src/audioSettings.ts` | 7 | `languageOptions`、`sampleRateOptions`、`formatOptions` | 音频语言/采样率/格式选项。 |
| `src/components/generationSettings.vue` | 114 | — | 生成设置表单。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

## 9. 逐帧拉片 `frameAnalysisNode`

> 路径：`packages/plugins/nodes/frameAnalysisNode/`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 578 | `persist`、`readDirectory`、`readError`、`loadModels`、`readMetadata`、`formatDuration`、`openReport`、`uploadVideo`、`selectAsset`、`startImport`、`importVideo`、`cancel`、`cancelAndWait`、`run`、`runAi`、`enhanceResult`、`processAi`、`processVideo` | 拉片节点：导入视频、本地镜头检测、提取关键帧/片段/音轨、AI 辅助描述、报告、生成独立素材节点、取消/持久化。 |
| `src/sceneDetector.ts` | 184 | `describeFrame`、`frameDistance`、`createSceneDetector(options)`、`requiredScore`、`emitBoundary`、`considerTransition`、`flushBoundary` | 本地镜头检测：RGB 空间差异 + 平滑直方图；自适应/内容阈值；闪帧抑制；最短镜头；尾段合并。 |
| `src/videoAnalysis.ts` | 315 | `analysisPath`、`runFfmpeg`、`analyzeVideo(options)`、`probe`、`detectScenes`、`enqueueChunk` | 视频分析：FFmpeg 解码分块、真实时间戳、镜头切点、关键帧/片段/音轨输出、进度。 |
| `src/aiAnalysis.ts` | 206 | `readAnnotation`、`analyzeSceneDescriptions(options)` | AI 辅助拉片：逐镜头多帧采样、景别/角度/运动/描述、全片总结、最多 200 镜。 |
| `src/resultNodes.ts` | 141 | `formatSceneTime`、`useResultNodes()`、`verify`、`create`、`remove`、`annotate` | 结果节点：按镜头创建图片/视频/音频节点、清理旧输出、标注清单。 |
| `src/analysisReport.vue` | 311 | — | 拉片报告：左侧镜头目录、右侧画面/视频/说明、下载 JSON。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

## 10. 3D 导演台 `director3dNode`

> 路径：`packages/plugins/nodes/director3dNode/`

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.vue` | 449 | `getModelPath`、`writeModel`、`loadModel`、`openEditor`、`addMannequin`、`exportToCanvas`、`addExportNode`、`exportVideo`、`exportImage`、`loadModels`、`renderPreview`、`setPrompt`、`generate` | 导演台节点：模型文档读写、打开编辑器、添加人偶、AI 生成方案、导出图片/视频节点、预览。 |
| `src/agentPrompt.ts` | 17 | `directorPrompt` | 导演台 AI 系统提示词。 |
| `src/agentTools.ts` | 168 | `checkSize`、`readPath`、`selectionPath`、`applyOperation`、`validateDraft`、`incomplete`、`createDirectorDraft` | AI 局部编辑工具：读取/修改场景、轨道、镜头；草稿校验；只提交完整方案。 |
| `src/scene.ts` | 259 | `sceneSchema`、`cameraViewSchema`、`createMannequinObject`、`applySceneSettings`、`getSceneLighting`、`applyLighting`、`updateSunShadow`、`createEmptyScene`、`createStage`、`captureCamera`、`capturePreview`、`disposeStage` | Three 场景：人偶、光照、阴影、相机、离屏预览、资源释放。 |
| `src/sceneAnimation.ts` | 89 | `directorPlanSchema`、`prepareSceneAnimation(runtime, plan)` | 动画方案：关键帧、镜头保持、LoopOnce、采样。 |
| `src/mannequin.ts` | 87 | `mannequinJoints`、`createMannequin(id, color, hiddenParts)` | 低多边形关节人偶：16 关节、米制、脚底 y=0、面向 +Z。 |
| `src/motion.ts` | 47 | `anchorSchema`、`cameraFramesSchema`、`applyCamera`、`prepareMotion`、`sampleMotion` | 相机运动：关键帧、时间采样、应用。 |
| `src/renderMedia.ts` | 96 | `renderImage(scene, anchor, aspect, time, signal, plan?, lighting?, settings?)`、`renderVideo(scene, plan, aspect, signal, onProgress)` | 离屏渲染图片/视频：帧循环、进度、取消。 |
| `src/directorPanel.vue` | 185 | `sendInstruction()` | 导演台 AI 对话面板。 |
| `src/directorTour.vue` | 59 | `complete()` | 首次操作引导。 |
| `src/lightDirection.vue` | 315 | `setAngle`、`commit`、`project`、`render`、`pointerAngle`、`startDrag`、`moveDrag`、`finishDrag`、`adjustDirection` | 光照方向控件：方位/高度、拖动、键盘。 |
| `src/sceneEditor.vue` | 834 | `selectPlan`、`previewSelectedPlan`、`loadScene`、`setAnimation`、`updateFrame`、`sampleTime`、`toggleControl`、`exitControl`、`handleKeyDown`、`handleKeyUp`、`changeFocalLength`、`pausePlayback`、`togglePlayback`、`seekTime`、`formatTime`、`updateAspect`、`captureThumbnail`、`refreshThumbnails`、`captureLightingReference`、`updateLighting`、`addAnchor`、`restoreAnchor`、`removeAnchor`、`closeEditor`、`releaseStage`、`blurEditor` | 导演台编辑器：方案列表、播放/时间轴、相机控制（WASD/滚轮调焦）、比例、缩略图、光照、关键帧、关闭保存。 |
| `src/threejson.d.ts` | 20 | `createJsonScene`、`getObjectByThreeJsonId`、`registerObject` | `threejson` 类型补充。 |
| `vite.config.ts` | 9 | 默认导出 | 节点构建配置。 |

## 11. 节点 MCP 函数

节点在同步 `setup` 中通过 `nodeTools.register` 注册函数。外部 Agent 先调用 `getNodeTools({ nodeIds })` 获取完整参数 schema，再调用 `nodeTools({ nodeId, name, args })`；`getAppState` 的 `connections[].state.tools` 不包含节点函数，为空是正常的。

| 节点 | 函数 | 说明 |
| --- | --- | --- |
| `textNode` | `node:setText({ text })` | 写入文本输出。 |
| `imageNode` | `node:setImage({ path, mimeType })` | 将工作区已有图片设为输出。 |
| `imageGenerationNode` | `node:getConfig` / `node:setConfig` / `node:setPrompt` / `node:generateImage` | 读取或修改生成配置、写入提示词、启动生成。 |
| `imageGenerationNode` | `node:setImage({ path, mimeType })` | 将工作区已有图片设为输出，不触发生成。 |
| `imageGenerationNode` | `node:setReference({ path, mimeType, label? })` | 自动创建并连接 `remote-imageNode` 作为参考图，写入 `referenceOrder`。 |
| `imageGenerationNode` | `node:setReferences({ references })` | 批量创建并连接图片素材节点，按数组顺序写入参考顺序。 |
| `videoNode` | `node:setVideo` | 设置视频输出。 |
| `videoGenerationNode` | `node:getConfig` / `node:setConfig` / `node:setPrompt` / `node:generateVideo` | 读取或修改生成配置、写入提示词、启动生成。 |
| `audioNode` | `node:setAudio` | 设置音频输出。 |
| `audioGenerationNode` | `node:getConfig` / `node:setConfig` / `node:setPrompt` / `node:generateAudio` | 读取或修改生成配置、写入提示词、启动生成。 |
| 内置图片、视频、音频生成节点 | `node:getGenerationStatus` / `node:cancelGeneration` | 查询或取消原节点的生成任务；素材节点不注册这两个函数，调用前以目标节点的 `getNodeTools` 清单为准。 |
| `trumanMap` | `node:worldBegin` / `node:worldApply` / `node:worldTool` | 白模场景工具，详见第 08 篇。 |

`node:setReference` 只接受工作区相对路径；文件必须存在且不超过 100 MB。参考图顺序由入边与 `referenceOrder` 决定，写提示词前用 `getCanvasEdges`、`getCanvasNodes` 核对 `{{ref N}}`。

## 12. 节点通用约定

1. **文件保存**：节点素材保存到工作区 `assets/<节点ID>/`；节点只保存相对路径/引用，不把二进制塞进画布 JSON。
2. **大文件**：单个导入文件 ≤100MB；生成中任务可恢复；取消后保留已有输出。
3. **端口类型**：`IMAGE`、`VIDEO`、`AUDIO`、`STRING`、`JSON` 等；连接前由 `isTypeCompatible` 校验。
4. **模型**：节点只读取宿主注入的模型列表；不在插件内保存供应商密钥。
5. **UI 复用**：优先使用 `@vidora/node-shared` 的 `promptInput`、`modelSelect`、`nodeError`、`mediaHistory`，保持交互一致。
6. **卸载清理**：取消请求、停止播放、释放 Blob URL/Three 资源；已保存作品不自动删除。
