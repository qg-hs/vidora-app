export type PluginInstallType = "node" | "tool" | "skill" | "provider" | "agent" | "ext";
export type PluginInstallRequest = { type: Exclude<PluginInstallType, "node" | "ext">; url: string; fileName: string };

export const desktopReleaseRepository = "qg-hs/vidora-app";
export const desktopReleasePage = `https://github.com/${desktopReleaseRepository}/releases/latest`;


export type updateSnapshot = {
  version: string;
  channel: string;
  hash: string;
  latestVersion: string;
  latestHash: string;
  error: string;
  updateAvailable: boolean;
  updateReady: boolean;
  updating: boolean;
  canUpdate: boolean;
  canInstallUpdate?: boolean;
  updateProgress?: { phase: "downloading" | "preparing"; received: number; total?: number };
  installFailure?: {
    attemptId: string;
    targetVersion: string;
    targetHash: string;
    currentVersion: string;
    currentHash: string;
    message: string;
    downloadUrl: string;
  };
};

export * from "./desktopMenu";
