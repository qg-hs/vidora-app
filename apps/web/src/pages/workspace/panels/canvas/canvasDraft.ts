import type { Edge, Node, Viewport } from "@xyflow/vue";

type CanvasGraph = { vidoraCanvas: true; nodes: Node[]; edges: Edge[]; viewport: Viewport };
export type CanvasDraft = { baseRevision: string; graph: string; protectedNodes: string[] };

function storageKey(directory: string, path: string) {
  return `vidora.canvasDraft:${JSON.stringify([directory, path])}`;
}

function parseGraph(text: string): CanvasGraph {
  const graph = JSON.parse(text) as CanvasGraph | null;
  if (graph?.vidoraCanvas !== true || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || !graph.viewport
    || ![graph.viewport.x, graph.viewport.y, graph.viewport.zoom].every(Number.isFinite) || graph.viewport.zoom <= 0
    || graph.nodes.some(node => !node || typeof node.id !== "string" || !node.id || /[\\/\0]/.test(node.id) || [".", ".."].includes(node.id))) {
    throw new Error("画布草稿格式无效");
  }
  const ids = new Set(graph.nodes.map(node => node.id));
  if (ids.size !== graph.nodes.length || graph.edges.some(edge => !edge || !ids.has(edge.source) || !ids.has(edge.target))) {
    throw new Error("画布草稿的节点或连线无效");
  }
  return graph;
}

function protectedData(node: Node) {
  return node.type === "remote-textNode" || typeof node.data?.textPath === "string" || !!node.data?.mediaTask || node.data?.exportProgress !== undefined;
}

export function createCanvasDraft(baseRevision: string, content: string): CanvasDraft {
  const graph = parseGraph(content);
  const protectedNodes = [];
  for (const node of graph.nodes) {
    if (!protectedData(node)) continue;
    protectedNodes.push(node.id);
    node.data = {};
  }
  return { baseRevision, graph: JSON.stringify(graph), protectedNodes };
}

export function readCanvasDraft(directory: string, path: string): CanvasDraft | undefined {
  const raw = sessionStorage.getItem(storageKey(directory, path));
  if (!raw) return;
  const draft = JSON.parse(raw) as CanvasDraft | null;
  if (!draft || !/^[a-f0-9]{64}$/.test(draft.baseRevision) || typeof draft.graph !== "string"
    || !Array.isArray(draft.protectedNodes) || draft.protectedNodes.some(id => typeof id !== "string")) throw new Error("画布草稿格式无效");
  return draft;
}

function sameDraft(left: CanvasDraft | undefined, right: CanvasDraft | undefined) {
  return !!left && !!right && JSON.stringify(left) === JSON.stringify(right);
}

export function keepCanvasDraft(directory: string, path: string, draft: CanvasDraft, previous?: CanvasDraft) {
  const existing = readCanvasDraft(directory, path);
  // ACT: 磁盘已有新版时，未另存的旧草稿不能被当前编辑会话的普通保存失败挤掉。
  if (existing && existing.baseRevision !== draft.baseRevision && !sameDraft(existing, previous)) return false;
  sessionStorage.setItem(storageKey(directory, path), JSON.stringify(draft));
  return true;
}

export function clearCanvasDraft(directory: string, path: string, draft: CanvasDraft) {
  if (sameDraft(readCanvasDraft(directory, path), draft)) sessionStorage.removeItem(storageKey(directory, path));
}

export function restoreCanvasDraft(draft: CanvasDraft, disk: { text: string; revision: string }) {
  if (draft.baseRevision !== disk.revision) return;
  const original = parseGraph(disk.text);
  const graph = parseGraph(draft.graph);
  const diskNodes = new Map(original.nodes.map(node => [node.id, node]));
  const protectedIds = new Set(draft.protectedNodes);
  for (const node of original.nodes) if (protectedData(node)) protectedIds.add(node.id);
  const draftNodes = new Map(graph.nodes.map(node => [node.id, node]));
  for (const id of protectedIds) {
    const before = diskNodes.get(id);
    const after = draftNodes.get(id);
    if (!before || !after || before.type !== after.type) return;
    // 同版恢复只补图结构，文本和生成任务数据从磁盘保留，不使用草稿中的副本。
    after.data = before.data;
  }
  return JSON.stringify(graph, null, 2) + "\n";
}
