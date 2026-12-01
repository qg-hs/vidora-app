import conf from "conf";
import { mkdirSync, realpathSync } from "@vidora/file";
import { resolve } from "node:path";
import type { RemoteTeam } from "@/utils/teams";
import type { A2aSettings } from "@/agent/a2a/settings";
import type { SavedMcpServer } from "@vidora/mcp/client";

const dataDirectory = process.env.VIDORA_DATA_DIR ?? resolve(import.meta.dirname, "../../../../../vidoraData");
mkdirSync(dataDirectory, { recursive: true });
const configDirectory = realpathSync(dataDirectory);
process.env.VIDORA_DATA_DIR = configDirectory;

const config = new conf<{ settings: Record<string, unknown>; pluginInstalledAt: Record<string, number>; disabledSkills: string[]; mcpServers: SavedMcpServer[]; mcpBundles: Record<string, string>; toolConfigs: Record<string, Record<string, unknown>>; nodeConfigs: Record<string, Record<string, unknown>>; extConfigs: Record<string, Record<string, unknown>>; disabledBuiltinNodes: string[]; disabledBuiltinExtensions: string[]; remoteConnections: Record<string, RemoteTeam>; a2a: A2aSettings }>({
  cwd: configDirectory,
  configName: "settings",
  configFileMode: 0o600,
  watch: true,
});

export default config;
