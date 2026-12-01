import { copyFile, mkdir, readdir, rm } from "@vidora/file";
import { basename, resolve, sep } from "node:path";
import pkg from "../../../package.json" with { type: "json" };

const desktopRoot = resolve(import.meta.dir, "..");
const targetRoot = resolve(desktopRoot, "src-tauri/target");
const outputRoot = resolve(desktopRoot, "release-assets");
const version = pkg.version;

const candidates = (await readdir(targetRoot, { recursive: true, withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") return [];
  throw error;
})).filter(entry => entry.isFile()).map(entry => resolve(entry.parentPath, entry.name))
  .filter(file => file.split(sep).join("/").includes("/release/bundle/"))
  .filter(file => /\.dmg$/.test(file)
    || /\.app\.tar\.gz(?:\.sig)?$/.test(file)
    || /\.(?:exe|deb)(?:\.sig)?$/.test(file)
    || /\.AppImage(?:\.tar\.gz)?(?:\.sig)?$/.test(file));

if (!candidates.length) throw new Error("未找到桌面安装包，请先执行 tauri build");

await rm(outputRoot, { recursive: true, force: true });
await mkdir(outputRoot, { recursive: true });

let copied = 0;
for (const source of candidates) {
  let name = basename(source);
  if (!/^Vidora\.app\.tar\.gz/.test(name) && !name.includes(version)) continue;
  if (/^Vidora\.app\.tar\.gz(?:\.sig)?$/.test(name)) {
    const normalized = source.split(sep).join("/");
    const arch = normalized.includes("x86_64-apple-darwin")
      || (normalized.includes("/release/bundle/macos/") && process.arch === "x64")
      ? "x64" : "aarch64";
    name = name.replace("Vidora.app.tar.gz", `Vidora_${version}_${arch}.app.tar.gz`);
  }
  await copyFile(source, resolve(outputRoot, name));
  copied++;
  console.log(`收集：${name}`);
}

console.log(`共 ${copied} 个发布文件：${outputRoot}`);
