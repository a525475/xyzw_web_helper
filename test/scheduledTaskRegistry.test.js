import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { availableTasks } from "../src/utils/batch/constants.js";

const source = await readFile(
  new URL("../src/views/BatchDailyTasks.vue", import.meta.url),
  "utf8",
);
const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1];
const ast = ts.createSourceFile(
  "BatchDailyTasks.js",
  script,
  ts.ScriptTarget.ES2022,
  true,
);
const declaration = ast.statements.find(
  (node) =>
    ts.isFunctionDeclaration(node) && node.name.text === "getScheduledTask",
);
const functions = Object.fromEntries(
  availableTasks.map(({ value }) => [value, () => value]),
);
// getScheduledTask 的组合分支会引用常量表未列出的辅助函数（如 batchActivityDrawAll），
// 这些函数在组件内真实存在。这里按 AST 找出被引用的标识符，只给缺失的那些补空桩，
// 保持“未知任务 id 必须返回 undefined”的原语义。
const referenced = new Set();
(function walk(node) {
  if (ts.isIdentifier(node)) referenced.add(node.text);
  ts.forEachChild(node, walk);
})(declaration);
const stubs = Object.fromEntries(
  [...referenced]
    // 内置对象（Object/Array/Promise…）不能补桩，否则会把真实实现顶掉
    .filter((name) => !(name in functions) && !(name in globalThis))
    .map((name) => [name, () => undefined]),
);
const context = vm.createContext({ ...stubs, ...functions });
vm.runInContext(declaration.getText(ast), context);

test("every configured scheduled task resolves to its existing implementation", () => {
  for (const { value } of availableTasks) {
    assert.equal(context.getScheduledTask(value), functions[value], value);
  }
});

test("unknown task identifiers cannot evaluate source or resolve inherited properties", () => {
  for (const value of [
    "missing",
    "constructor",
    "toString",
    "__proto__",
    "globalThis.executed = true",
  ]) {
    assert.equal(context.getScheduledTask(value), undefined);
  }
  assert.equal(context.executed, undefined);
});
