import pkg from "./package.json" with { type: "json" };

export const appConfig = {
  app: {
    name: "Vidora",
    identifier: "local.vidora.desktop",
    version: pkg.version,
    urlSchemes: ["vidora"],
  },
};

export default appConfig;
