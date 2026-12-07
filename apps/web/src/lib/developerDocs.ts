import rootReadme from "../../../../README.md?raw";
import agents from "../../../../AGENTS.md?raw";

const docModules = import.meta.glob("../../../../docs/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const packageModules = import.meta.glob([
  "../../../../packages/*/readme.md",
  "../../../../packages/*/README.md",
], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export type DeveloperDoc = {
  path: string;
  title: string;
  content: string;
};

const titles: Record<string, string> = {
  "docs/pluginDevelopment.md": "插件开发指南",
  "docs/development.md": "开发与扩展指南",
  "packages/nodeScaffold/readme.md": "节点脚手架",
  "packages/toolScaffold/readme.md": "工具脚手架",
  "packages/extScaffold/readme.md": "扩展脚手架",
  "packages/mcp/README.md": "MCP 接入",
  "packages/i18n/readme.md": "多语言维护",
  "AGENTS.md": "开发规范",
  "docs/README.md": "文档目录",
  "docs/CONTRIBUTING.md": "贡献指南",
  "docs/CODE_OF_CONDUCT.md": "社区行为准则",
  "README.md": "项目首页",
};

const priority = [
  "docs/pluginDevelopment.md",
  "docs/development.md",
  "packages/nodeScaffold/readme.md",
  "packages/toolScaffold/readme.md",
  "packages/extScaffold/readme.md",
  "packages/mcp/README.md",
  "packages/i18n/readme.md",
  "AGENTS.md",
  "docs/README.md",
  "docs/CONTRIBUTING.md",
  "docs/CODE_OF_CONDUCT.md",
  "README.md",
];

function normalize(file: string) {
  return file.replace(/^(?:\.\.\/)+/, "");
}

function titleOf(content: string, path: string) {
  const match = content.match(/^#\s+(.+)$/m);
  return match?.[1]?.replace(/^[\d.]+\s*/, "").trim() || path.split("/").at(-1) || path;
}

const entries = [
  ...Object.entries({ ...docModules, ...packageModules }).map(([file, content]) => ({ path: normalize(file), content })),
  { path: "AGENTS.md", content: agents },
  { path: "README.md", content: rootReadme },
];

export const developerDocs: DeveloperDoc[] = entries
  .map(({ path, content }) => ({ path, content, title: titles[path] ?? titleOf(content, path) }))
  .sort((left, right) => {
    const leftIndex = priority.indexOf(left.path);
    const rightIndex = priority.indexOf(right.path);
    return (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex)
      - (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex)
      || left.title.localeCompare(right.title);
  });

export const developerDocByPath = new Map(developerDocs.map(doc => [doc.path, doc]));
