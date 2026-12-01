import { expect, test } from "bun:test";
import { nodeToolPermissionsSchema } from "@vidora/tool-canvas/runtime";
import { createCanvasQueries } from "./canvasQueries";

function createReader() {
  const nodes = ["node1", "node2"].map(id => ({ id, position: { x: 0, y: 0 }, data: {} }));
  let revision = 0;
  const read = createCanvasQueries({
    nodes: () => nodes,
    edges: () => [],
    findNode: id => nodes.find(node => node.id === id),
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    selectedCount: () => 0,
    nodeRevision: () => revision,
    edgeRevision: () => 0,
    canvases: async () => [],
    nodeTypes: () => [],
    nodeTools: () => ({ version: 0, tools: [], *list() {}, async call() {} }),
    nodeToolPermissions: () => nodeToolPermissionsSchema.parse({}),
  });
  const signal = new AbortController().signal;
  return {
    query: (name: string, args: Record<string, unknown> = {}) => read({ name, args }, "canvas1", signal),
    changeCanvas: () => { revision++; },
  };
}

test("首次查找画布时省略、null、空字符串和空白游标等价", async () => {
  const { query } = createReader();
  for (const cursorArgs of [{}, { cursor: null }, { cursor: "" }, { cursor: " " }, { cursor: "\t\n " }]) {
    expect(await query("getCanvas", cursorArgs)).toMatchObject({ canvasId: "canvas1", hasMore: false, nextCursor: null });
    expect(await query("findCanvasNodes", { ...cursorArgs, limit: 1 })).toMatchObject({ nodes: [{ id: "node1" }], hasMore: true });
  }
});

test("真实游标可以续页，伪造、查询变化和画布变化的游标仍被拒绝", async () => {
  const { query, changeCanvas } = createReader();
  const first = await query("findCanvasNodes", { limit: 1 });
  expect(first.nextCursor).toBeString();
  expect(await query("findCanvasNodes", { limit: 1, cursor: first.nextCursor })).toMatchObject({ nodes: [{ id: "node2" }], hasMore: false, nextCursor: null });
  await expect(query("findCanvasNodes", { limit: 1, cursor: "fake" })).rejects.toThrow("分页游标无效");
  await expect(query("findCanvasNodes", { limit: 2, cursor: first.nextCursor })).rejects.toThrow("分页游标已失效");
  changeCanvas();
  await expect(query("findCanvasNodes", { limit: 1, cursor: first.nextCursor })).rejects.toThrow("分页游标已失效");
});
