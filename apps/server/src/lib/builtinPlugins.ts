export type BuiltinPlugins = {
  tool: Set<string>;
  node: Set<string>;
  ext: Set<string>;
  agent: Set<string>;
  skill: Set<string>;
};

let current: BuiltinPlugins | undefined;

export function setBuiltinPlugins(value: BuiltinPlugins) {
  current = value;
}

export function getBuiltinPlugins(): BuiltinPlugins {
  if (!current) throw new Error("内置插件清单尚未初始化");
  return current;
}
