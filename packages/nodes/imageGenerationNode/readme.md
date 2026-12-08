# 图片生成节点

根据提示词生成图片，也可使用已有图片和文本作为参考，制作角色、场景或分镜图。

## 输入与输出

- 输入支持图片和文本；连接的文本会作为生成要求的一部分。
- 输出一张生成图片，可继续用作图片或视频生成的参考。

## 使用方法

1. 选中节点，在下方选择图片模型；没有模型时先在设置中添加图片模型。
2. 输入画面要求，按需连接图片或文本参考，并在提示词中引用它们。
3. 点击比例与分辨率区域，选择当前模型提供的选项。
4. 点击“生成图片”；生成过程中可点击“停止生成”。
5. 完成后在节点内查看结果，选中节点可从上方下载或放大预览。

参考素材可在输入区调整顺序或移除。连接的节点需要已有内容，修改提示词或设置后需再次点击生成才会产生新图片。

## Agent/MCP 函数

通过 `getNodeTools({ nodeIds: [...] })` 查询实际 schema，再用 `nodeTools({ nodeId, name, args })` 调用：

| 函数 | 说明 |
| --- | --- |
| `node:getConfig` | 读取当前模型、尺寸、比例、`other` 与可选模型能力。 |
| `node:setConfig` | 修改模型、尺寸、比例或 `other`；不启动生成。 |
| `node:setPrompt` | 写入普通图片生成提示词；不启动生成。 |
| `node:setImage({ path, mimeType })` | 将工作区已有图片设为节点输出。 |
| `node:setReference({ path, mimeType, label? })` | 仅在画布没有可复用源节点时使用；已有节点输出请用 `connectNodes` 直接连接。会新建并连接一个图片素材节点。 |
| `node:setReferences({ references })` | 仅在画布没有可复用源节点时使用；已有节点输出请用 `connectNodes` 直接连接。会批量新建图片素材节点，按数组顺序写入参考顺序。 |
| `node:generateImage` | 启动后台生成；用 `node:getGenerationStatus` 查询结果。 |
| `node:cancelGeneration` | 取消当前生成。 |

`path` 使用工作区相对路径，例如 `assets/R01.png`；文件必须存在且不超过 100 MB。`setReference` 会新建 `remote-imageNode`，不要把画布上已有源节点的输出再复制成素材节点；同一资产跨镜复用同一源节点。参考图顺序按入边和 `referenceOrder`，写提示词前核对 `{{ref N}}`。
