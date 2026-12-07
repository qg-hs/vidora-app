import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";
import { lstat, mkdir, readFile, readdir, writeAtomic } from "@vidora/file";
import { basename, dirname, resolve } from "node:path";
import { directoryRevision, replaceDirectory } from "@/utils/plugins/initialize";

type SkillState = { seen: Set<string>; revisions: Record<string, string> };

async function readState(marker: string): Promise<SkillState | null> {
  const source = await readFile(marker, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (source === null) return { seen: new Set(), revisions: {} };
  try {
    const saved: unknown = JSON.parse(source);
    // ACT: 兼容旧版数组记录；缺少 revision 时对已安装的内置技能执行一次内容同步。
    if (Array.isArray(saved)) {
      return { seen: new Set(saved.filter((id): id is string => typeof id === "string")), revisions: {} };
    }
    if (saved && typeof saved === "object") {
      const record = saved as { seen?: unknown; revisions?: unknown };
      const seen = Array.isArray(record.seen) ? record.seen.filter((id): id is string => typeof id === "string") : [];
      const revisions = Object.fromEntries(Object.entries(record.revisions ?? {})
        .filter((entry): entry is [string, string] => typeof entry[0] === "string" && typeof entry[1] === "string"));
      return { seen: new Set(seen), revisions };
    }
    throw new Error("技能初始化记录格式无效");
  } catch (error) {
    console.warn("跳过内置技能同步，避免恢复已卸载的技能：", error);
    return null;
  }
}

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
  const state = await readState(marker);
  if (!state) return builtinIds;

  const occupied = new Set([
    ...(await readdir(targetDirectory)).map(name => name.toLowerCase()),
    ...loadSkillsFromDir({ dir: targetDirectory, source: "user" }).skills.map(skill => skill.name.toLowerCase()),
  ]);
  for (const skill of bundled) {
    const id = skill.name.toLowerCase();
    const source = dirname(skill.filePath);
    const target = resolve(targetDirectory, skill.name);
    const revision = await directoryRevision(source);
    const exists = await lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    try {
      if (!state.seen.has(id)) {
        // ACT: 用户自建的同名技能优先；不覆盖，也不把它记为内置已安装。
        if (occupied.has(id)) continue;
        await replaceDirectory(source, target, ".builtinSkill-");
        occupied.add(id);
        state.seen.add(id);
        state.revisions[id] = revision;
        continue;
      }
      if (!exists) {
        // ACT: 用户已卸载的内置技能不恢复，只更新记录避免重复尝试。
        state.revisions[id] = revision;
        continue;
      }
      if (state.revisions[id] !== revision) {
        await replaceDirectory(source, target, ".builtinSkill-");
        state.revisions[id] = revision;
      }
    } catch (error) {
      // 单个技能更新失败不阻塞服务启动；下次启动会按旧 revision 重试。
      console.warn(`内置技能同步失败：${skill.name}`, error);
    }
  }
  await writeAtomic(marker, JSON.stringify({
    seen: [...state.seen],
    revisions: Object.fromEntries([...state.seen].map(id => [id, state.revisions[id] ?? ""])),
  }), { mode: 0o600 }).catch(error => console.warn("内置技能初始化记录写入失败：", error));
  return builtinIds;
}
