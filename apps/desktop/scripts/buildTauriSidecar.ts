import { $ } from "bun";
import { chmod, cp, mkdir, rm } from "@vidora/file";
import { resolve } from "node:path";

const projectDir = resolve(import.meta.dirname, "../../..");
const binaryDirectory = resolve(projectDir, "apps/desktop/src-tauri/binaries");

const target = (() => {
  const arch = process.arch;
  if (process.platform === "darwin") return `${arch === "arm64" ? "aarch64" : "x86_64"}-apple-darwin`;
  if (process.platform === "win32") return `${arch === "arm64" ? "aarch64" : "x86_64"}-pc-windows-msvc`;
  if (process.platform === "linux") return `${arch === "arm64" ? "aarch64" : "x86_64"}-unknown-linux-gnu`;
  throw new Error(`不支持的桌面平台：${process.platform} ${process.arch}`);
})();
const requestedTarget = process.env.TAURI_ENV_TARGET_TRIPLE;
if (requestedTarget && requestedTarget !== target) {
  throw new Error(`Tauri 目标 ${requestedTarget} 与当前 Bun sidecar 目标 ${target} 不一致，请使用对应架构的 Bun 构建`);
}

// 复用现有服务端构建，保留 Bun 运行时、原生模块、Worker 和 WASM 资源。
await $`${process.execPath} run build:server`.cwd(projectDir).env({ ...process.env, VIDORA_TAURI_TARGET: target });
await rm(binaryDirectory, { recursive: true, force: true });
await mkdir(binaryDirectory, { recursive: true });

const extension = process.platform === "win32" ? ".exe" : "";
const targetPath = resolve(binaryDirectory, `vidora-server-${target}${extension}`);
await cp(process.execPath, targetPath);
await chmod(targetPath, 0o755);
console.log(`Tauri sidecar 已生成：${targetPath}`);
