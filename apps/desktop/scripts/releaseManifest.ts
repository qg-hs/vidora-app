import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "@vidora/file";
import { resolve } from "node:path";
import pkg from "../../../package.json" with { type: "json" };

const assetsRoot = resolve(import.meta.dir, "../release-assets");

function argument(name: string) {
  return process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
}

const version = argument("version") ?? pkg.version;
const tag = argument("tag") ?? `v${version}`;
const baseUrl = argument("base-url") ?? `https://github.com/qg-hs/vidora-app/releases/download/${tag}`;
const notes = argument("notes") ?? process.env.VIDORA_RELEASE_NOTES ?? `Vidora ${version}`;

const files = (await readdir(assetsRoot).catch((error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") return [];
  throw error;
})).sort();
const platforms: Record<string, { signature: string; url: string }> = {};

async function addPlatform(key: string, assetName: string) {
  if (!files.includes(assetName)) throw new Error(`缺少更新包：${assetName}`);
  const signatureName = `${assetName}.sig`;
  if (!files.includes(signatureName)) throw new Error(`缺少更新签名：${signatureName}`);
  const signature = (await readFile(resolve(assetsRoot, signatureName), "utf8")).trim();
  if (!signature) throw new Error(`更新签名为空：${signatureName}`);
  platforms[key] = {
    signature,
    url: `${baseUrl}/${assetName}`,
  };
}

await addPlatform("darwin-aarch64", `Vidora_${version}_aarch64.app.tar.gz`);
await addPlatform("darwin-x86_64", `Vidora_${version}_x64.app.tar.gz`);
await addPlatform("windows-x86_64", `Vidora_${version}_x64-setup.exe`);
await addPlatform("windows-aarch64", `Vidora_${version}_arm64-setup.exe`);

const linuxAppImage = `Vidora_${version}_amd64.AppImage`;
const legacyLinuxAppImage = `${linuxAppImage}.tar.gz`;
const linuxUpdater = !files.includes(`${linuxAppImage}.sig`) && files.includes(legacyLinuxAppImage)
  ? legacyLinuxAppImage : linuxAppImage;
await addPlatform("linux-x86_64", linuxUpdater);
const linuxDeb = `Vidora_${version}_amd64.deb`;
if (linuxUpdater === linuxAppImage || files.includes(`${linuxDeb}.sig`)) {
  await addPlatform("linux-x86_64-deb", linuxDeb);
}
await addPlatform("linux-aarch64", `Vidora_${version}_aarch64.AppImage`);
await addPlatform("linux-aarch64-deb", `Vidora_${version}_arm64.deb`);

const latest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms,
};
await writeFile(resolve(assetsRoot, "latest.json"), `${JSON.stringify(latest, null, 2)}\n`);

const checksums: string[] = [];
for (const name of files) {
  if (name === "latest.json" || name === "SHA256SUMS") continue;
  checksums.push(`${createHash("sha256").update(await readFile(resolve(assetsRoot, name))).digest("hex")}  ${name}`);
}
await writeFile(resolve(assetsRoot, "SHA256SUMS"), `${checksums.join("\n")}\n`);

console.log(`已生成 latest.json：${Object.keys(platforms).join(", ")}`);
console.log(`已生成 SHA256SUMS：${checksums.length} 个文件`);
