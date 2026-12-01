import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { lstat, readdir } from "@vidora/file";
import { basename, join, relative, sep } from "node:path";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";

export const assets = new Hono();
type AssetEntry = { name: string; path: string; type: "file" | "directory"; children?: AssetEntry[] };

async function listEntries(root: string, directory: string): Promise<AssetEntry[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return Promise.all(entries.filter(entry => entry.isFile() || entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name, "zh-CN", { numeric: true }))
    .map(async entry => {
      const path = join(directory, entry.name);
      return {
        name: entry.name,
        path: relative(root, path).split(sep).join("/"),
        type: entry.isDirectory() ? "directory" : "file",
        ...(entry.isDirectory() ? { children: await listEntries(root, path) } : {}),
      };
    }));
}

assets.get("/list", async c => {
  const directory = await u.assets.getAssetsDirectory();
  c.header("Cache-Control", "no-store");
  return c.json(success({ entries: await listEntries(directory, directory) }));
});

assets.post("/mkdir", async c => {
  const parsed = z.object({ path: z.string().min(1).max(4096) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  await u.assets.createAssetDirectory(parsed.data.path);
  return c.json(success());
});

assets.get("/read", async c => {
  const parsed = z.object({ path: z.string().min(1).max(4096), download: z.literal("true").optional() }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const root = await u.assets.getAssetsDirectory();
  const { directory, path } = await u.workspaceFile.resolveWorkspacePath(root, parsed.data.path);
  u.workspaceFile.protectWorkspaceRoot(directory, path);
  if (!(await lstat(path)).isFile()) return c.json(error("只能读取文件", null, 400), 400);
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "sandbox",
    "X-Content-Type-Options": "nosniff",
  };
  if (parsed.data.download === "true") headers["Content-Disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(basename(path))}`;
  return new Response(Bun.file(path), { headers });
});

assets.delete("/remove", async c => {
  const parsed = z.object({ path: z.string().min(1).max(4096) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  await u.assets.removeAsset(parsed.data.path);
  return c.json(success());
});

assets.post("/rename", async c => {
  const parsed = z.object({ path: z.string().min(1).max(4096), target: z.string().min(1).max(4096) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  await u.assets.moveAsset(parsed.data.path, parsed.data.target);
  return c.json(success());
});

assets.use("/save", bodyLimit({
  maxSize: u.assets.maxAssetBytes,
  onError: c => c.json(error("素材文件不能超过 100 MB", null, 413), 413),
}));

assets.put("/save", async c => {
  const parsed = z.object({ path: z.string().min(1).max(4096) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  await u.assets.writeAssetFile(parsed.data.path, Buffer.from(await c.req.arrayBuffer()));
  return c.json(success());
});
