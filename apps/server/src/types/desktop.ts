export type PluginInstallType = "node" | "tool" | "skill" | "provider" | "agent" | "ext";
export type PluginInstallRequest = { type: Exclude<PluginInstallType, "node" | "ext">; url: string; fileName: string };

export const desktopReleaseRepository = "qg-hs/vidora-app";
export const desktopReleasePage = `https://github.com/${desktopReleaseRepository}/releases/latest`;


export type updateSnapshot = {
  version: string;
  latestVersion: string;
  error: string;
  updateAvailable: boolean;
  updateReady: boolean;
  updating: boolean;
  updateProgress?: { phase: "downloading" | "preparing"; received: number; total?: number };
};

export * from "./desktopMenu";
