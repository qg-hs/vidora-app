import { $ } from "bun";
import { readdir, rm } from "@vidora/file";
import { resolve } from "node:path";

const projectDir = resolve(import.meta.dirname, "../../..");
const requestedGroup = process.argv[2];
if (requestedGroup && !["nodes", "tools", "ext", "plugins", "teams"].includes(requestedGroup)) {
  throw new Error(`未知构建组：${requestedGroup}`);
}

// ACT: Bun 1.3.14 在 Linux 的 --filter 会误读小驼峰目录；修复后可复用根目录的批量构建命令。
const development = requestedGroup === "plugins";
const env = { ...process.env, NODE_ENV: development ? "dev" : "production" };
const groups = requestedGroup === "teams" ? ["teams"] : !requestedGroup || development ? ["tools", "nodes", "ext"] : [requestedGroup];
for (const group of groups) {
  const groupDirectory = resolve(projectDir, "packages/plugins", group);
  if (group === "teams") {
    await rm(resolve(projectDir, "build/agents"), { recursive: true, force: true });
  } else if (group === "tools") {
    await rm(resolve(projectDir, "build/tools"), { recursive: true, force: true });
  } else {
    await rm(resolve(projectDir, "build/mfPlugins", group), { recursive: true, force: true });
    await rm(resolve(projectDir, "build/pluginMetadata", group), { recursive: true, force: true });
  }
  for (const entry of await readdir(groupDirectory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    await $`${process.execPath} run build`.cwd(resolve(groupDirectory, entry.name)).env(env);
  }
}

if (!requestedGroup) {
  await $`${process.execPath} run build`.cwd(resolve(projectDir, "apps/web"));
  await $`${process.execPath} run build`.cwd(resolve(projectDir, "apps/server"));
}
