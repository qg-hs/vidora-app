# API 入口

- 桌面主进程与独立 Server 都通过 `apps/server/src/app.ts` 的 `createApp` 装配同一套路由。桌面使用本机随机端口；独立 Server 默认监听 `127.0.0.1:3000`。
- Web 使用同源 `/api/*`，开发环境由 Vite 代理到独立 Server。业务不依赖用户登录。相关接口仍校验来源、工作区路径和桌面宿主能力；MCP 连接仍使用独立访问凭据。
- 文本模型读取 `settings.customProviders`。媒体模型执行 `vidoraData/providers/` 下已安装的供应商适配器；模型请求均由服务端发送。公开预设目录仅在配置供应商时按需访问。
- 普通项目、配置、素材与媒体任务继续走独立模式的原数据目录。旧平台数据不迁移，旧平台媒体任务不会自动提交。
- 路由的完整清单以生成的 `apps/server/src/router.ts` 和 `apps/server/src/routes/` 源码为准；修改路由文件后执行 `bun run --cwd apps/server routes`。
