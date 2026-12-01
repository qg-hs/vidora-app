import { expect, test } from "bun:test";
import { z } from "zod";
import { sandboxRequestSchema } from "./schema";

test("模型工具 schema 不包含路径正则，仍保留文件结构与长度限制", () => {
  const schema = z.toJSONSchema(sandboxRequestSchema, { io: "input", target: "draft-07" });
  expect(JSON.stringify(schema)).not.toContain('"pattern"');
  expect(schema).toMatchObject({ properties: { files: { items: { properties: { path: { type: "string", minLength: 1, maxLength: 4096 } } } } } });
});

test("文件、导入目标和导出路径都在运行时拒绝越界或无效路径", () => {
  const withFile = (path: string) => ({ files: [{ path, content: "" }] });
  const withImport = (target: string) => ({ imports: [{ path: "skill/script.py", target }] });
  const withExportPath = (path: string) => ({ exports: [{ path, target: "result.txt" }] });
  const withExportTarget = (target: string) => ({ exports: [{ path: "result.txt", target }] });

  for (const request of [withFile, withImport, withExportPath, withExportTarget]) {
    expect(sandboxRequestSchema.safeParse({ command: "true", ...request("目录/.hidden.txt") }).success).toBe(true);
    for (const path of ["", "/absolute", ".", "..", "../file", "a/./b", "a/../b", "a//b", "a/", "a\\b", "C:/a", "a\u0000b", "a\n", "a\u007f", "a".repeat(4097)]) {
      expect(sandboxRequestSchema.safeParse({ command: "true", ...request(path) }).success).toBe(false);
    }
  }
});
