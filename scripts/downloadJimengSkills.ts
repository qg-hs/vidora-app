import { mkdir, rm, writeAtomic } from "@vidora/file";
import { join, resolve } from "node:path";

type JimengSkill = {
  skill_id: string;
  skill_name: string;
  markdown_url?: string;
  [key: string]: unknown;
};

type JimengListData = {
  skills?: JimengSkill[];
  total_count?: number;
  has_more?: boolean;
  next_offset?: number;
};

type JimengResponse = {
  ret?: string;
  errmsg?: string;
  data?: JimengListData;
};

const listUrl = "https://jimeng.jianying.com/mweb/v1/creation_agent/v2/skill/market/list?aid=513695&web_version=7.5.0&da_version=3.3.42&aigc_features=app_lip_sync";
const outputRoot = process.argv[2] ? resolve(process.argv[2]) : join(import.meta.dir, "..", "work", "jimengSkills");
const maxConcurrency = 6;
const requestTimeoutMs = 30_000;
const downloadTimeoutMs = 120_000;
const maxAttempts = 3;

async function withRetry<T>(action: () => Promise<T>) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await action();
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) await Bun.sleep(attempt * 1000);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function fetchPage(offset: number) {
  const response = await fetch(listUrl, {
    method: "POST",
    headers: {
      accept: "application/json, text/plain, */*",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      source: 3,
      offset,
      limit: 100,
      tag_list: [],
      is_active: true,
      is_test: false,
    }),
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
  if (!response.ok) throw new Error(`列表请求失败：HTTP ${response.status}`);
  const result = (await response.json()) as JimengResponse;
  if (result.ret !== "0" || !result.data) {
    throw new Error(`列表接口返回错误：ret=${result.ret} ${result.errmsg ?? ""}`);
  }
  return result.data;
}

function errorDetail(output: string) {
  const text = output.trim().replace(/\s+/g, " ");
  return text.length > 300 ? `${text.slice(0, 300)}...` : text;
}

async function runTar(args: string[]) {
  const proc = Bun.spawn(["tar", ...args], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, exitCode };
}

function assertSafeEntries(names: string[]) {
  if (!names.length) throw new Error("压缩包为空");
  for (const name of names) {
    if (!name || name.startsWith("/") || name.includes("\\") || name.split("/").includes("..")) {
      throw new Error(`压缩包包含不安全路径：${name}`);
    }
  }
}

async function extractSkill(skill: JimengSkill) {
  const markdownUrl = skill.markdown_url;
  if (!markdownUrl) throw new Error("缺少下载地址");
  const skillId = skill.skill_id;
  const zipPath = join(outputRoot, `.download-${skillId}.zip`);
  const skillDir = join(outputRoot, `skill${skillId}`);
  try {
    const response = await fetch(markdownUrl, { signal: AbortSignal.timeout(downloadTimeoutMs) });
    if (!response.ok) throw new Error(`下载失败：HTTP ${response.status}`);
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw new Error("返回内容不是 ZIP");
    await writeAtomic(zipPath, buffer);

    const listing = await runTar(["-tf", zipPath]);
    if (listing.exitCode !== 0) throw new Error(`读取压缩包目录失败：${errorDetail(listing.stderr)}`);
    const entries = listing.stdout.split(/\r?\n/).filter(Boolean);
    assertSafeEntries(entries);

    await mkdir(skillDir, { recursive: true });
    const extraction = await runTar(["-xf", zipPath, "-C", skillDir]);
    if (extraction.exitCode !== 0) throw new Error(`解压失败：${errorDetail(extraction.stderr)}`);
    return { bytes: buffer.length, entries: entries.length };
  } finally {
    await rm(zipPath, { force: true });
  }
}

await mkdir(outputRoot, { recursive: true });
console.log(`输出目录：${outputRoot}`);
console.log("获取技能列表...");

const skills: JimengSkill[] = [];
let offset = 0;
while (true) {
  const data = await withRetry(() => fetchPage(offset));
  const pageSkills = data.skills ?? [];
  skills.push(...pageSkills);
  console.log(`  已获取 ${skills.length}/${data.total_count ?? "?"}`);
  if (!data.has_more || pageSkills.length === 0) break;
  const nextOffset = data.next_offset ?? offset + pageSkills.length;
  if (nextOffset <= offset) break;
  offset = nextOffset;
}

const downloadable = skills.filter((skill) => Boolean(skill.markdown_url));
console.log(`共 ${skills.length} 条，可下载 ${downloadable.length} 条，无内容 ${skills.length - downloadable.length} 条`);

const failures: Array<{ skillId: string; skillName: string; message: string }> = [];
const downloadedIds = new Set<string>();
let nextIndex = 0;
let finished = 0;

async function worker() {
  while (true) {
    const index = nextIndex++;
    if (index >= downloadable.length) return;
    const skill = downloadable[index];
    try {
      const result = await withRetry(() => extractSkill(skill));
      downloadedIds.add(skill.skill_id);
      finished++;
      if (finished % 20 === 0 || finished === downloadable.length) {
        console.log(`进度 ${finished}/${downloadable.length}，最近：${skill.skill_name}（${Math.ceil(result.bytes / 1024)} KB，${result.entries} 项）`);
      }
    } catch (error) {
      finished++;
      const message = error instanceof Error ? error.message : String(error);
      failures.push({ skillId: skill.skill_id, skillName: skill.skill_name, message });
      console.error(`失败：${skill.skill_id} ${skill.skill_name}：${message}`);
    }
  }
}

await Promise.all(Array.from({ length: Math.min(maxConcurrency, downloadable.length) }, () => worker()));

const catalog = skills.map((skill) => ({
  ...skill,
  downloaded: downloadedIds.has(skill.skill_id),
  localDirectory: downloadedIds.has(skill.skill_id) ? `skill${skill.skill_id}` : null,
}));
const catalogPath = join(outputRoot, "skills.json");
await writeAtomic(catalogPath, JSON.stringify(catalog, null, 2));
console.log(`完成：成功 ${downloadedIds.size}/${downloadable.length}，无内容 ${skills.length - downloadable.length}，元数据 ${catalogPath}`);
if (failures.length) {
  console.error(`有 ${failures.length} 条下载失败：`);
  for (const failure of failures) console.error(`- ${failure.skillId} ${failure.skillName}：${failure.message}`);
  process.exitCode = 1;
}
