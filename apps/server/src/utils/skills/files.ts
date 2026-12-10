import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";
import { createReadStream, lstat, readdir, readFile, realpath, rm } from "@vidora/file";
import { createHash } from "node:crypto";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import conf from "@/utils/conf";
import { isWithin, writeWorkspaceFile } from "@/utils/workspace/files";

export const maxBytes = 20 * 1024 * 1024;
// 记录附属文件的手动排序；不改动真实文件名，避免影响 SKILL.md 内部的相对链接。
const orderFileName = ".vidoraOrder.json";

export function skillRevision(content: string | Uint8Array) {
  return createHash("sha256").update(content).digest("hex");
}

export async function readSkillSnapshot(target: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const info = await lstat(target);
  if (!info.isFile()) throw Object.assign(new Error("只能读取普通文件"), { status: 403 });
  const tooLarge = () => Object.assign(new Error("技能文件不能超过 20 MB"), { status: 413 });
  if (info.size > maxBytes) throw tooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  // ACT: 限制实际读取量，避免文件通过大小检查后又增长。
  for await (const chunk of createReadStream(target, { end: maxBytes, signal })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.byteLength;
    if (size > maxBytes) throw tooLarge();
    chunks.push(bytes);
  }
  const bytes = Buffer.concat(chunks, size);
  if (bytes.includes(0)) throw Object.assign(new Error("该文件不是文本内容"), { status: 400 });
  let content: string;
  try { content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw Object.assign(new Error("该文件不是有效的 UTF-8 文本"), { status: 400 }); }
  return { content, revision: skillRevision(bytes) };
}

export async function assertSkillRevision(target: string, revision: string, signal?: AbortSignal) {
  if ((await readSkillSnapshot(target, signal)).revision !== revision) {
    throw Object.assign(new Error("技能文件已被修改，请重新读取并合并后再保存"), { status: 409, code: "ESTALE" });
  }
}

export function directory() {
  return resolve(dirname(conf.path), "skills");
}

export function isEnabled(name: string) {
  return !conf.get("disabledSkills", []).includes(name);
}

export async function setEnabled(name: string, enabled: boolean) {
  await resolveSkill(name);
  const disabledSkills = new Set(conf.get("disabledSkills", []));
  if (enabled) disabledSkills.delete(name);
  else disabledSkills.add(name);
  conf.set("disabledSkills", [...disabledSkills]);
}

async function verifyRoot() {
  const root = directory();
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw Object.assign(new Error("技能根目录必须是非符号链接目录"), { status: 403 });
  }
  return { root, actualRoot: await realpath(root) };
}

async function verifyChain(actualRoot: string, start: string, target: string, finalKind: "file" | "directory" = "file") {
  let path = start;
  for (const part of relative(start, target).split(sep)) {
    path = resolve(path, part);
    const info = await lstat(path).catch((err: NodeJS.ErrnoException) => {
      throw Object.assign(new Error(err.code === "ENOENT" ? "文件不存在" : "技能路径无效"), { status: err.code === "ENOENT" ? 404 : 403 });
    });
    const isFinal = path === target;
    const expectDirectory = !isFinal || finalKind === "directory";
    if (info.isSymbolicLink() || (expectDirectory ? !info.isDirectory() : !info.isFile()) || !isWithin(actualRoot, await realpath(path))) {
      throw Object.assign(new Error("技能路径不能包含符号链接、特殊文件或越界目录"), { status: 403 });
    }
    if (isFinal && finalKind === "file" && info.size > maxBytes) throw Object.assign(new Error("技能文件不能超过 20 MB"), { status: 413 });
  }
}

// ACT: 安装/导出与编辑器共用段名规则，各自保留路径规范化方式。
export function isSafeSegment(part: string) {
  return !!part && part !== "." && part !== ".."
    && !/[\\/<>:"|?*\x00-\x1f]/.test(part) && !/[. ]$/.test(part)
    && !/^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(part.split(".")[0]!.trimEnd());
}

function validatePath(path: string) {
  const parts = path.split(/[\\/]/);
  if (!parts.length || parts.some(part => !isSafeSegment(part))) {
    throw Object.assign(new Error("文件路径无效"), { status: 400 });
  }
  return parts;
}

// 只有技能根目录的直接子目录、且以 SKILL.md 声明的技能，才拥有独立资料目录。
export function isDirectoryManifest(root: string, manifest: string) {
  return basename(manifest) === "SKILL.md" && dirname(dirname(manifest)) === root;
}

async function containsSkillManifest(path: string) {
  return lstat(join(path, "SKILL.md")).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
}

export async function assertSkillAttachment(baseDir: string, target: string) {
  if (target === baseDir || !isWithin(baseDir, target)) throw Object.assign(new Error("文件路径超出技能目录"), { status: 403 });
  const leaf = basename(target).toLowerCase();
  if (leaf === "skill.md" || leaf === orderFileName.toLowerCase()) {
    throw Object.assign(new Error("不能将技能主文件或系统管理文件当作附属资料"), { status: 403 });
  }
  for (let dir = dirname(target); dir !== baseDir; dir = dirname(dir)) {
    if (await containsSkillManifest(dir)) throw Object.assign(new Error("文件属于目录内的另一项技能"), { status: 403 });
  }
}

async function resolveSkill(name: string) {
  const { root, actualRoot } = await verifyRoot();
  const skill = loadSkillsFromDir({ dir: root, source: "user" }).skills.find(skill => skill.name === name);
  if (!skill) throw Object.assign(new Error("技能不存在"), { status: 404 });
  const mainTarget = resolve(skill.filePath);
  if (mainTarget === root || !isWithin(root, mainTarget)) throw Object.assign(new Error("技能文件超出目录范围"), { status: 403 });
  await verifyChain(actualRoot, root, mainTarget);
  const baseDir = dirname(mainTarget);
  const isDirectorySkill = isDirectoryManifest(root, mainTarget);
  return { root, actualRoot, mainTarget, baseDir, isDirectorySkill };
}

export async function uninstall(name: string) {
  const { mainTarget, baseDir, isDirectorySkill } = await resolveSkill(name);
  if (isDirectorySkill) {
    const entries = await readdir(baseDir, { recursive: true, withFileTypes: true });
    if (entries.some(entry => entry.name.toLowerCase() === "skill.md" && resolve(entry.parentPath, entry.name) !== mainTarget)) {
      throw Object.assign(new Error("目录中包含其他技能，不能整体卸载"), { status: 409 });
    }
  }
  // ACT: 非标准目录布局仅删除主文件，保留可能与其他技能共享的目录。
  await rm(isDirectorySkill ? baseDir : mainTarget, { recursive: isDirectorySkill });
  conf.set("disabledSkills", conf.get("disabledSkills", []).filter(item => item !== name));
}

export async function locate(name: string, path?: string) {
  const { actualRoot, mainTarget, baseDir, isDirectorySkill } = await resolveSkill(name);
  if (!path) return { target: mainTarget, isMain: true };
  validatePath(path);
  const target = resolve(baseDir, path);
  if (target === mainTarget) return { target, isMain: true };
  if (!isDirectorySkill) throw Object.assign(new Error("该技能没有可编辑的附属文件"), { status: 400 });
  await assertSkillAttachment(baseDir, target);
  await verifyChain(actualRoot, baseDir, target);
  return { target, isMain: false };
}

// 供新增文件与移动的目标路径复用：父目录须已存在，目标本身不能已存在。
export async function resolveNewFile(name: string, path: string) {
  const { actualRoot, baseDir, isDirectorySkill } = await resolveSkill(name);
  if (!isDirectorySkill) throw Object.assign(new Error("该技能没有可编辑的附属文件"), { status: 400 });
  validatePath(path);
  const target = resolve(baseDir, path);
  await assertSkillAttachment(baseDir, target);
  const parent = dirname(target);
  if (parent !== baseDir) await verifyChain(actualRoot, baseDir, parent, "directory");
  const exists = await lstat(target).catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return null; throw err; });
  if (exists) throw Object.assign(new Error("已存在同名文件或目录"), { status: 409 });
  return target;
}

export async function move(name: string, sourcePath: string, targetPath: string) {
  const { target: source, isMain } = await locate(name, sourcePath);
  if (isMain) throw Object.assign(new Error("不能移动主文件"), { status: 400 });
  const target = await resolveNewFile(name, targetPath);
  return { source, target };
}

async function readOrder(baseDir: string) {
  try {
    const parsed: unknown = JSON.parse(await readFile(resolve(baseDir, orderFileName), "utf8"));
    return Array.isArray(parsed) && parsed.every(item => typeof item === "string") ? parsed : [];
  } catch { return []; }
}

export async function list(name: string) {
  const { root, actualRoot, mainTarget, baseDir, isDirectorySkill } = await resolveSkill(name);
  const mainPath = relative(root, mainTarget).split(sep).join("/");
  if (!isDirectorySkill) return { mainPath, files: [mainPath] };
  const files: string[] = [];
  async function walk(dir: string, prefix: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name.toLowerCase() === orderFileName.toLowerCase()) continue;
      if (files.length >= 2000) throw Object.assign(new Error("技能文件过多，无法列出"), { status: 413 });
      const entryPath = resolve(dir, entry.name);
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (isWithin(actualRoot, await realpath(entryPath)) && !await containsSkillManifest(entryPath)) await walk(entryPath, relPath);
      } else if (entry.isFile() && isWithin(actualRoot, await realpath(entryPath))) {
        files.push(relPath);
      }
    }
  }
  await walk(baseDir, "");
  const known = new Set(files);
  const order = (await readOrder(baseDir)).filter(path => path !== "SKILL.md" && known.has(path));
  const ordered = new Set(order);
  const remaining = files.filter(path => path !== "SKILL.md" && !ordered.has(path)).sort((left, right) => left.localeCompare(right));
  return { mainPath: "SKILL.md", files: ["SKILL.md", ...order, ...remaining] };
}

export async function saveOrder(name: string, order: string[]) {
  const { baseDir, isDirectorySkill } = await resolveSkill(name);
  if (!isDirectorySkill) throw Object.assign(new Error("该技能没有可编辑的附属文件"), { status: 400 });
  if (new Set(order).size !== order.length) throw Object.assign(new Error("顺序列表包含重复路径"), { status: 400 });
  const { files } = await list(name);
  const known = new Set(files);
  if (order.some(path => path === "SKILL.md" || !known.has(path))) {
    throw Object.assign(new Error("顺序列表包含无效或不存在的文件"), { status: 400 });
  }
  await writeWorkspaceFile(resolve(baseDir, orderFileName), JSON.stringify(order));
}
