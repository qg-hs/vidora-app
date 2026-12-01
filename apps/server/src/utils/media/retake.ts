import { mkdtemp, readFile, rm, stat, withFileAccess } from "@vidora/file";
import type { ProviderVideoRetakeCapability } from "@vidora/providers";
import type { MediaGenerationRequest } from "@vidora/tools-scaffold/runtime";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareWorkspaceFfmpeg } from "@/utils/ffmpeg";
import { resolveWorkspacePath } from "@/utils/workspace/files";
import { readPriceReference } from "./priceReference";

function invalid(message: string): never {
  throw Object.assign(new Error(message), { status: 400 });
}

export async function inspectRetake(
  directory: string, request: MediaGenerationRequest, capability: ProviderVideoRetakeCapability, signal?: AbortSignal,
) {
  const selection = request.retake!;
  if (request.videos?.length || request.images?.length || request.audios?.length || request.referenceOrder?.length
    || request.firstFrame || request.lastFrame || request.mode || request.duration !== undefined) {
    invalid("重拍仅接受一个待编辑视频和区间，不可同时提供普通生成模式、时长或参考素材");
  }
  const { startMs, endMs, source } = selection;
  const length = endMs - startMs;
  if (length < Math.ceil(capability.minSeconds * 1000) || length > Math.floor(capability.maxSeconds * 1000)) {
    invalid("片段时长不在模型支持范围内");
  }
  const metadata = await readPriceReference(directory, source, "video", signal);
  if (!metadata.duration) {
    await prepareWorkspaceFfmpeg(signal);
    invalid("无法读取原视频时长，请确认视频文件格式和内容");
  }
  if (endMs > Math.floor(metadata.duration * 1000)) invalid("重拍区间超出原视频时长");
  return metadata;
}

export async function readRetakeClip(directory: string, selection: NonNullable<MediaGenerationRequest["retake"]>, maxBytes: number, signal?: AbortSignal) {
  const { ffmpeg } = await prepareWorkspaceFfmpeg(signal);
  const { path } = await resolveWorkspacePath(directory, selection.source.path);
  const temp = await mkdtemp(join(tmpdir(), "vidora-retake-"));
  const output = join(temp, "clip.mp4");
  try {
    await withFileAccess([path], "read", async () => {
      signal?.throwIfAborted();
      const child = Bun.spawn([ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin",
        "-ss", String(selection.startMs / 1000), "-protocol_whitelist", "file",
        "-format_whitelist", "mov,matroska,webm,ogg,avi,mpegts,mpeg", "-threads", "2", "-i", path,
        "-map", "0:V:0", "-map", "0:a:0?", "-t", String((selection.endMs - selection.startMs) / 1000),
        "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-threads", "2",
        "-pix_fmt", "yuv420p", "-preset", "fast", "-c:a", "aac", "-movflags", "+faststart",
        "-fs", String(maxBytes), "-n", output], {
        signal, timeout: 120000, stdin: "ignore", stdout: "ignore", stderr: "ignore", windowsHide: true,
        env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "FFREPORT")),
      });
      const code = await child.exited;
      signal?.throwIfAborted();
      if (code !== 0) invalid("无法裁出重拍片段，请检查视频编码和文件内容");
    }, signal);
    const info = await stat(output);
    if (!info.size || info.size >= maxBytes) invalid("重拍片段为空或超过媒体大小限制");
    const bytes = await readFile(output, { signal });
    return { type: "base64" as const, data: bytes.toString("base64"), mimeType: "video/mp4", name: "clip.mp4" };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
