import { createHash } from "node:crypto";
import { copyFile, existsSync, mkdir, readFile, writeFile } from "@vidora/file";
import { resolve } from "node:path";
import config from "../../../app.config";

const desktopRoot = resolve(import.meta.dir, "..");
const bundleRoot = resolve(desktopRoot, "src-tauri/target/release/bundle");
const releaseRoot = resolve(bundleRoot, "release");
const version = process.argv.find(argument => argument.startsWith("--version="))?.slice("--version=".length) ?? config.app.version;
const tag = process.argv.find(argument => argument.startsWith("--tag="))?.slice("--tag=".length) ?? `v${version}`;
const baseUrl = process.argv.find(argument => argument.startsWith("--base-url="))?.slice("--base-url=".length)
  ?? `https://github.com/qg-hs/vidora-app/releases/download/${tag}`;

type Platform = { signature: string; url: string };
const platforms: Record<string, Platform> = {};
const assets: { source: string; name: string }[] = [];

async function addPlatform(key: string, source: string, assetName: string) {
  const signaturePath = `${source}.sig`;
  if (!existsSync(source) || !existsSync(signaturePath)) return;
  const signature = (await readFile(signaturePath, "utf8")).trim();
  platforms[key] = { signature, url: `${baseUrl}/${assetName}` };
  assets.push({ source, name: assetName });
}

await mkdir(releaseRoot, { recursive: true });

// macOS updater 包由 Tauri 生成在同级目录；发布时使用带版本和架构的稳定文件名。
const macArm = resolve(bundleRoot, "macos/Vidora.app.tar.gz");
const macIntel = resolve(bundleRoot, "macos-x64/Vidora.app.tar.gz");
if (existsSync(macArm)) await addPlatform("darwin-aarch64", macArm, `Vidora_${version}_aarch64.app.tar.gz`);
if (existsSync(macIntel)) await addPlatform("darwin-x86_64", macIntel, `Vidora_${version}_x64.app.tar.gz`);

const macDmg = resolve(bundleRoot, "dmg/Vidora_" + version + "_aarch64.dmg");
if (existsSync(macDmg)) assets.push({ source: macDmg, name: `Vidora_${version}_aarch64.dmg` });

const windowsSetup = resolve(bundleRoot, "nsis/Vidora_" + version + "_x64-setup.exe");
if (existsSync(windowsSetup)) await addPlatform("windows-x86_64", windowsSetup, `Vidora_${version}_x64-setup.exe`);

const linuxAppImageName = `Vidora_${version}_amd64.AppImage`;
const linuxAppImage = resolve(bundleRoot, "appimage", linuxAppImageName);
if (existsSync(linuxAppImage) && existsSync(`${linuxAppImage}.sig`)) {
  await addPlatform("linux-x86_64", linuxAppImage, linuxAppImageName);
} else {
  await addPlatform("linux-x86_64", `${linuxAppImage}.tar.gz`, `${linuxAppImageName}.tar.gz`);
}
const linuxDebName = `Vidora_${version}_amd64.deb`;
await addPlatform("linux-x86_64-deb", resolve(bundleRoot, "deb", linuxDebName), linuxDebName);

if (!Object.keys(platforms).length) throw new Error("未找到可发布的 Tauri updater 产物，请先执行 bun run build:tauri");

const latest = {
  version,
  notes: process.env.VIDORA_RELEASE_NOTES ?? `Vidora ${version}`,
  pub_date: new Date().toISOString(),
  platforms,
};
await writeFile(resolve(releaseRoot, "latest.json"), `${JSON.stringify(latest, null, 2)}\n`);
const checksums: string[] = [];
for (const asset of assets) {
  const target = resolve(releaseRoot, asset.name);
  await copyFile(asset.source, target);
  checksums.push(`${createHash("sha256").update(await readFile(target)).digest("hex")}  ${asset.name}`);
}
await writeFile(resolve(releaseRoot, "SHA256SUMS"), `${checksums.join("\n")}\n`);

console.log(`latest.json 已生成：${resolve(releaseRoot, "latest.json")}`);
for (const [platform, value] of Object.entries(platforms)) console.log(`  ${platform}: ${value.url}`);
