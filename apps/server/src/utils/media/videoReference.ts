import { constants, mkdtemp, open, readFile, rm, stat } from "@vidora/file";
import type { MediaReference } from "@vidora/tools-scaffold/runtime";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveWorkspacePath } from "@/utils/workspace/files";
import { detectMimeType } from "./priceReference";

const videoExtensions: Record<string, string> = { "video/quicktime": "mov", "video/webm": "webm", "video/ogg": "ogv" };

function invalid(message: string): never {
  throw Object.assign(new Error(message), { status: 400 });
}

export async function readSilentVideoReference(
  directory: string, reference: MediaReference, ffmpeg: string, maxBytes: number, signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const { path } = await resolveWorkspacePath(directory, reference.path);
  const source = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
  let temp: string | undefined;
  try {
    const info = await source.stat();
    if (!info.isFile() || !info.size || info.size > maxBytes) invalid("参考视频为空或超过媒体大小限制");
    const header = Buffer.alloc(16);
    await source.read(header, 0, header.length, 0);
    const mimeType = detectMimeType(header, reference.mimeType);
    if (!mimeType.startsWith("video/")) invalid("参考媒体类型须为视频");
    const extension = videoExtensions[mimeType] ?? "mp4";
    const fastStart = extension === "mp4" || extension === "mov" ? ["-movflags", "+faststart"] : [];
    temp = await mkdtemp(join(tmpdir(), "vidoraVideoReference"));
    const output = join(temp, `reference.${extension}`);
    signal?.throwIfAborted();
    // 只读已校验的文件描述符。仅复制首条非封面视频流，不重编码，也不在失败时发送原文件。
    const child = Bun.spawn([ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-xerror",
      "-protocol_whitelist", "fd", "-format_whitelist", "mov,matroska,webm,ogg,avi,mpegts,mpeg",
      "-max_streams", "32", "-i", "fd:", "-map", "0:V:0", "-an", "-sn", "-dn",
      "-map_metadata", "-1", "-map_chapters", "-1", "-c:v", "copy", ...fastStart, "-fs", String(maxBytes), "-n", output], {
      signal, timeout: 30000, stdin: source.fd, stdout: "ignore", stderr: "ignore", windowsHide: true,
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "FFREPORT")),
    });
    const code = await child.exited;
    signal?.throwIfAborted();
    if (code !== 0) invalid("无法提取参考视频画面，已停止发送。请检查视频格式和 FFmpeg 版本");
    const { size } = await stat(output);
    if (!size || size >= maxBytes) invalid("去音后的参考视频为空或超过媒体大小限制");
    const bytes = await readFile(output, { signal });
    return { type: "base64" as const, data: bytes.toString("base64"), mimeType: detectMimeType(bytes, mimeType), name: reference.path };
  } finally {
    try { await source.close(); }
    finally { if (temp) await rm(temp, { recursive: true, force: true }); }
  }
}
