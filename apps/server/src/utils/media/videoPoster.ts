import { constants, lstat, mkdir, open, readFile, writeAtomic } from "@vidora/file";
import type { Stats } from "@vidora/file";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import conf from "@/utils/conf";
import { getStatus } from "@/utils/ffmpeg";

const posterDirectory = join(dirname(conf.path), "videoPosters");
const maxPosterBytes = 128 * 1024;
const pendingPosters = new Map<string, Promise<Buffer | undefined>>();
let posterQueue = Promise.resolve();
let ffmpegStatus: { expiresAt: number; path: Promise<string | null> } | undefined;

function sourceRevision(info: Stats) {
  return `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
}

function getPosterFfmpeg() {
  if (!ffmpegStatus || ffmpegStatus.expiresAt <= Date.now()) {
    ffmpegStatus = {
      expiresAt: Date.now() + 15_000,
      path: getStatus().then(({ tools }) => tools.ffmpeg.error ? null : tools.ffmpeg.path),
    };
  }
  return ffmpegStatus.path;
}

async function extractPoster(path: string, revision: string, signal: AbortSignal) {
  signal.throwIfAborted();
  // 可选封面不触发 FFmpeg 安装弹窗，也不占用交互预览的转换队列。
  const ffmpeg = await getPosterFfmpeg();
  if (!ffmpeg) return;
  signal.throwIfAborted();

  const source = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await source.stat();
    if (!info.isFile() || sourceRevision(info) !== revision) return;
    const header = Buffer.alloc(8);
    await source.read(header, 0, header.length, 0);
    const mov = ["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"].includes(header.toString("ascii", 4));
    const formats = mov
      ? ["-f", "mov", "-format_whitelist", "mov", "-enable_drefs", "0", "-use_absolute_path", "0"]
      : ["-format_whitelist", "matroska,webm,avi,asf,mpeg,mpegts,ogg"];
    signal.throwIfAborted();
    // 只传入已验证的可寻址文件描述符，不让子进程二次打开工作区路径或访问外部文件/网络。
    const child = Bun.spawn([ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-protocol_whitelist", "fd",
      "-max_streams", "32", "-max_pixels", "16777216", "-threads", "1", ...formats, "-i", "fd:",
      "-map", "0:V:0", "-frames:v", "1", "-filter_threads", "1",
      "-vf", "scale=w=min(480\\,iw):h=min(480\\,ih):force_original_aspect_ratio=decrease",
      "-c:v", "mjpeg", "-q:v", "5", "-threads", "1", "-fs", String(maxPosterBytes), "-f", "image2pipe", "pipe:1"], {
      stdin: source.fd, stdout: "pipe", stderr: "ignore", signal, windowsHide: true,
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "FFREPORT")),
    });
    const [bytes, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), child.exited]).finally(() => child.exited);
    signal.throwIfAborted();
    const poster = Buffer.from(bytes);
    if (code !== 0 || poster.length < 4 || poster.length > maxPosterBytes || poster.readUInt16BE(0) !== 0xffd8
      || poster.readUInt16BE(poster.length - 2) !== 0xffd9 || sourceRevision(await source.stat()) !== revision) return;
    return poster;
  } finally { await source.close(); }
}

// path 必须先经工作区权限和路径解析。缓存是派生文件，不写入画布或素材目录。
export async function readVideoPoster(path: string) {
  const info = await lstat(path);
  if (!info.isFile() || !info.size) return;
  const revision = sourceRevision(info);
  const key = createHash("sha256").update(JSON.stringify([path, revision])).digest();
  const id = key.toString("hex");
  // ACT: 固定 2048 个槽，最多 256 MiB。碰撞直接替换，完整指纹不匹配时重建，不做磁盘扫描或清理任务。
  const slot = key.readUInt16BE(0) % 2048;
  const destination = join(posterDirectory, `${slot}.cache`);
  const cached = await readFile(destination).catch(() => undefined);
  if (cached && cached.length > key.length && cached.subarray(0, key.length).equals(key)) return cached.subarray(key.length);

  const pending = pendingPosters.get(id);
  if (pending) return pending;
  if (pendingPosters.size >= 64) return;

  // ACT: 单路后台抽帧；同一文件版本只排一次，过期的排队任务不启动子进程。
  const signal = AbortSignal.timeout(20_000);
  const task = posterQueue.then(async () => {
    const poster = await extractPoster(path, revision, signal);
    if (!poster) return;
    try {
      await mkdir(posterDirectory, { recursive: true, mode: 0o700 });
      await writeAtomic(destination, Buffer.concat([key, poster]));
    } catch (error) { console.warn("视频封面缓存写入失败", (error as NodeJS.ErrnoException).code); }
    return poster;
  }).catch((error: unknown) => {
    if (!signal.aborted) console.warn("首帧封面生成失败", (error as NodeJS.ErrnoException).code);
    return undefined;
  }).finally(() => { pendingPosters.delete(id); });
  pendingPosters.set(id, task);
  posterQueue = task.then(() => {});
  return task;
}
