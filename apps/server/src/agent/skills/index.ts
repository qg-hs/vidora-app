import { t } from "@/lib/i18n";
import { existsSync, mkdir, realpath } from "@vidora/file";
import { basename, dirname, join, relative, sep } from "node:path";
import { loadSkills, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import type { SkillContext, SkillLocation, SkillScope } from "@vidora/tools-scaffold/runtime";
import conf from "@/utils/conf";
import { assertSkillAttachment, assertSkillRevision, directory, isDirectoryManifest, isEnabled, readSkillSnapshot, skillRevision } from "@/utils/skills/files";
import { isWithin, lockWorkspaceFiles, resolveWorkspacePath, writeWorkspaceFile } from "@/utils/workspace/files";

export function loadAgentSkills(cwd: string, scope?: SkillScope) {
  if (scope !== undefined && scope !== "workspace" && scope !== "global") throw new Error("技能范围无效");
  const result = loadSkills({
    cwd,
    agentDir: join(cwd, ".agent"),
    includeDefaults: false,
    // 同名技能由工作区优先，列表与运行时共用 SDK 的扫描规则。
    skillPaths: [
      ...(scope !== "global" ? [join(cwd, "skill")] : []),
      ...(scope !== "workspace" ? [join(dirname(conf.path), "skills")] : []),
    ].filter(existsSync),
  });
  result.skills = result.skills.filter(skill => !isWithin(directory(), skill.filePath) || isEnabled(skill.name));
  return result;
}

export function createSkillContext(cwd: string): SkillContext {
  const skillScope = (filePath: string): SkillScope => isWithin(join(cwd, "skill"), filePath) ? "workspace" : "global";
  // ACT: 兼容先 read 再 update 的旧调用；只记当前上下文最近读取的版本，不把文件内容留在内存里。
  const readRevisions = new Map<string, string>();

  async function locate(request: SkillLocation, create = false) {
    const scope = create ? request.scope ?? "workspace" : request.scope;
    const skill = loadAgentSkills(cwd, scope).skills.find(skill => skill.name === request.name);
    if (!skill && !create) throw new Error(t`技能不存在：${request.name}`);
    if (!skill && (request.name.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(request.name))) throw new Error("新技能 ID 必须为不超过 64 字符的小写短横线名称");
    const targetScope = scope ?? skillScope(skill!.filePath);
    const root = await realpath(targetScope === "workspace" ? cwd : dirname(conf.path));
    const { path: scopeDirectory } = await resolveWorkspacePath(root, targetScope === "workspace" ? "skill" : "skills", true);
    const baseDirectory = skill?.baseDir ?? join(scopeDirectory, request.name);
    if (!isWithin(scopeDirectory, baseDirectory)) throw new Error("技能目录超出指定范围");
    const { path: skillDirectory } = await resolveWorkspacePath(scopeDirectory, relative(scopeDirectory, baseDirectory), true);
    const mainFile = skill ? basename(skill.filePath) : "SKILL.md";
    const path = request.path ?? mainFile;
    const { path: target } = await resolveWorkspacePath(skillDirectory, path, true);
    const filePath = relative(skillDirectory, target).split(sep).join("/");
    const manifest = filePath === mainFile;
    if (!manifest) {
      if (!skill) throw new Error("请先创建技能的 SKILL.md，再添加参考资料");
      if (!isDirectoryManifest(scopeDirectory, join(skillDirectory, mainFile))) {
        throw Object.assign(new Error("该技能没有独占的附属资料目录，只能操作主文件"), { status: 403 });
      }
      await assertSkillAttachment(skillDirectory, target);
    }
    return { name: request.name, scope: targetScope, path: filePath, target, manifest };
  }

  async function write(request: SkillLocation & { content: string; revision?: string }, create: boolean, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const { target, manifest, ...document } = await locate(request, create);
    if (manifest) {
      const { frontmatter } = parseFrontmatter(request.content);
      if (frontmatter.name !== request.name || typeof frontmatter.description !== "string" || !frontmatter.description.trim()) {
        throw new Error("SKILL.md 必须包含匹配的 name 和非空 description");
      }
    }
    if (request.content.includes("\u0000")) throw new Error("内容不能包含空字符");
    const expected = create ? undefined : request.revision ?? readRevisions.get(target);
    if (!create && !expected) throw Object.assign(new Error("修改前请先读取文件，并提供返回的 revision"), { status: 409, code: "ESTALE" });
    const release = await lockWorkspaceFiles([target], { signal });
    try {
      if (expected) await assertSkillRevision(target, expected, signal);
      signal?.throwIfAborted();
      if (create) await mkdir(dirname(target), { recursive: true });
      signal?.throwIfAborted();
      await writeWorkspaceFile(target, request.content, create);
      readRevisions.delete(target);
      return { ...document, revision: skillRevision(request.content) };
    } finally { release(); }
  }

  return {
    list: scope => loadAgentSkills(cwd, scope).skills.map(({ name, description, filePath, disableModelInvocation }) => ({
      name, description, filePath, disableModelInvocation, scope: skillScope(filePath),
    })),
    async read(request, signal) {
      signal?.throwIfAborted();
      const { target, manifest, ...document } = await locate(request);
      const snapshot = await readSkillSnapshot(target, signal);
      readRevisions.delete(target);
      readRevisions.set(target, snapshot.revision);
      if (readRevisions.size > 128) readRevisions.delete(readRevisions.keys().next().value!);
      return { ...document, ...snapshot };
    },
    create: (request, signal) => write(request, true, signal),
    update: (request, signal) => write(request, false, signal),
  };
}
