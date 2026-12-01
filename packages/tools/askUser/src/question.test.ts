import { expect, test } from "bun:test";
import type { QuestionContext, QuestionRequest, ToolContext } from "@vidora/tools-scaffold/runtime";
import plugin from "./index";

const base = { title: "确认设置", question: "选择方式或填写说明" };
const radio = { field: "mode", title: "方式", type: "radio", options: ["方式一", "方式二"] };

async function createFixture() {
  const calls: QuestionRequest[] = [];
  const question: QuestionContext = { async ask(_id, request) {
    calls.push(request);
    return { answer: "测试" };
  } };
  const [tool] = await plugin.createTools({ question } as ToolContext);
  const context = {} as Parameters<NonNullable<typeof tool>["execute"]>[4];
  return { calls, tool: tool!, ask: (args: Record<string, unknown>) => tool!.execute("test", { ...base, ...args }, undefined, undefined, context) };
}

test("动态表单兼容模型补入的空选项数组，并保留选择字段的选项", async () => {
  const { ask, calls, tool } = await createFixture();
  const fields = [radio, { field: "notes", title: "说明", type: "textarea", options: [] }];
  for (const opts of [{}, { options: [] }]) await ask({ fields, ...opts });
  expect(calls).toHaveLength(2);
  for (const request of calls) {
    expect(request.options).toBeUndefined();
    expect(request.fields?.[0]?.options).toEqual(radio.options);
    expect(request.fields?.[1]?.options).toBeUndefined();
  }
  expect(tool.parameters).toMatchObject({ properties: { options: { type: "array" } } });
});

test("单选和自由回答不变，有冲突的选项不进入提问流程", async () => {
  const { ask, calls } = await createFixture();
  await ask({ options: ["确认"], fields: [] });
  await ask({ options: [], fields: [] });
  expect(calls[0]).toMatchObject({ options: ["确认"] });
  expect(calls[1]?.options).toBeUndefined();
  await expect(ask({ fields: [radio], options: ["确认"] })).rejects.toThrow("动态表单不能同时提供顶层选项");
  for (const options of [[], undefined]) {
    await expect(ask({ fields: [{ ...radio, options }] })).rejects.toThrow("选择类字段必须提供选项");
  }
  expect(calls).toHaveLength(2);
});
