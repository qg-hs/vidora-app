import { cp, readFile, realpath, rm } from "@vidora/file";
import { dirname, resolve } from "node:path";

export default async function copyDocumentPackages(nodeModulesDirectory: string) {
  const serverDirectory = resolve(import.meta.dir, "..");
  const nativeDirectory = dirname(await realpath(Bun.resolveSync("@firecrawl/anydoc", serverDirectory)));
  const metadata = JSON.parse(await readFile(resolve(nativeDirectory, "package.json"), "utf8")) as {
    optionalDependencies?: Record<string, string>;
  };
  const optionalDependencies = metadata.optionalDependencies ?? {};
  const gnuDesktop = process.env.VIDORA_TAURI_TARGET?.endsWith("-linux-gnu");
  // ACT: AppImage 会递归扫描 ELF；GNU 桌面产物不能包含依赖 musl 的可选二进制。
  for (const packageName of ["@firecrawl/anydoc", "@firecrawl/anydoc-wasm", ...Object.keys(optionalDependencies)]) {
    const destination = resolve(nodeModulesDirectory, packageName);
    await rm(destination, { recursive: true, force: true });
    if (gnuDesktop && packageName.endsWith("-musl")) continue;
    let entrypoint: string;
    try {
      entrypoint = Bun.resolveSync(packageName, packageName in optionalDependencies ? nativeDirectory : serverDirectory);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (!(packageName in optionalDependencies) || !["ERR_MODULE_NOT_FOUND", "MODULE_NOT_FOUND"].includes(code ?? "")) throw error;
      continue;
    }
    await cp(dirname(await realpath(entrypoint)), destination, { recursive: true, dereference: true });
  }
}
