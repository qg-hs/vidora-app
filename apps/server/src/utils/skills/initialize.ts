import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeAtomic } from "@vidora/file";
import { basename, dirname, resolve } from "node:path";

export default async function initializeSkills(sourceDirectory: string, targetDirectory?: string) {
  const bundled = loadSkillsFromDir({ dir: sourceDirectory, source: "user" }).skills.filter(skill =>
    basename(skill.filePath) === "SKILL.md" && dirname(dirname(skill.filePath)) === sourceDirectory);
  const builtinIds = new Set(bundled.map(skill => skill.name.toLowerCase()));
  if (builtinIds.size !== bundled.length || bundled.some(({ name }) => !/^[a-z0-9][a-z0-9-]{0,63}$/i.test(name))) {
    throw new Error("内置技能 ID 重复或不合法");
  }
  if (!targetDirectory || !builtinIds.size) return builtinIds;

  await mkdir(targetDirectory, { recursive: true });
  if (!(await lstat(targetDirectory)).isDirectory()) return builtinIds;
  const marker = resolve(targetDirectory, "initializedSkillIds.json");
  const initialized = await readFile(marker, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "[]";
    throw error;
  });
  let seen: Set<string>;
  try {
    const saved: unknown = JSON.parse(initialized);
    if (!Array.isArray(saved) || !saved.every(id => typeof id === "string")) throw new Error("技能初始化记录格式无效");
    seen = new Set(saved);
  } catch (error) {
    console.warn("跳过内置技能同步，避免恢复已卸载的技能：", error);
    return builtinIds;
  }
  const additions = bundled.filter(skill => !seen.has(skill.name.toLowerCase()));
  if (!additions.length) return builtinIds;

  const occupied = new Set([
    ...(await readdir(targetDirectory)).map(name => name.toLowerCase()),
    ...loadSkillsFromDir({ dir: targetDirectory, source: "user" }).skills.map(skill => skill.name.toLowerCase()),
  ]);
  for (const skill of additions) {
    const id = skill.name.toLowerCase();
    if (!occupied.has(id)) {
      const temporary = await mkdtemp(resolve(targetDirectory, ".builtinSkill"));
      try {
        await cp(dirname(skill.filePath), temporary, { recursive: true, force: false });
        await rename(temporary, resolve(targetDirectory, skill.name));
      } finally {
        // ACT: 只清理本轮的隐藏暂存目录；已有技能从不参与复制或替换。
        await rm(temporary, { recursive: true, force: true }).catch(error => console.warn("内置技能暂存目录清理失败：", error));
      }
    }
    seen.add(id);
  }
  await writeAtomic(marker, JSON.stringify([...seen]), { mode: 0o600 });
  return builtinIds;
}
