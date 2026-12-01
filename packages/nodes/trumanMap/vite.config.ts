import { createNodeConfig } from "@vidora/nodes-scaffold";
import { compactAnimationData } from "./animationDataCompaction.ts";

export default createNodeConfig({
  name: "trumanMap",
  displayName: "白模预演TrumanMap",
  author: "qg-hs",
  github: "",
}, import.meta.url, { plugins: [compactAnimationData()] });
