import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const component = await readFile(new URL("../src/views/BatchDailyTasks.vue", import.meta.url), "utf8");
const script = component.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)?.[1];
const source = ts.createSourceFile("BatchDailyTasks.js", script, ts.ScriptTarget.Latest, true);
const names = new Set(["waitForConnectionSlot", "releaseConnectionSlot", "ensureConnection", "startBatch"]);
const declarations = source.statements
  .filter((s) => ts.isVariableStatement(s) && s.declarationList.declarations.some((d) => names.has(d.name.getText(source))))
  .map((s) => s.getText(source))
  .join("\n");

function fixture({ leasing }) {
  const logs = [];
  const state = { runs: 0, closed: 0, connected: false, connects: 0 };
  const context = {
    selectedTokens: { value: ["account-a"] },
    tokens: { value: [{ id: "account-a", name: "账号甲", token: "fixture" }] },
    tokenStatus: { value: {} },
    isRunning: { value: false },
    shouldStop: { value: false },
    currentRunningTokenId: { value: null },
    connectionQueue: { active: 1 },
    batchSettings: { maxActive: 2, reconnectDelay: 0, commandDelay: 0, taskDelay: 0 },
    addLog: (log) => logs.push(log),
    message: { info() {}, warning() {}, success() {} },
    setTimeout: (cb) => cb(),
    waitForConnection: async () => state.connected,
    isGameTokenRunning: () => leasing,
    tokenStore: {
      getWebSocketStatus: () => (state.connected ? "connected" : "disconnected"),
      createWebSocketConnection() { state.connects++; },
      closeWebSocketConnection() { state.closed++; },
      sendMessageWithPromise: async () => ({}),
    },
    DailyTaskRunner: class { async run() { state.runs++; return { incomplete: 0 }; } },
  };
  vm.createContext(context);
  vm.runInContext(`${declarations}\nglobalThis.api = { startBatch, waitForConnectionSlot };`, context);
  return { context, state, logs, ...context.api };
}

test("账号被在线游戏占用时，批量任务直接报出可操作原因而不是超时", async () => {
  const f = fixture({ leasing: true });
  await f.startBatch();
  const text = f.logs.map((l) => l.message).join(" | ");
  assert.match(text, /在线游戏/, `日志应包含占用原因，实际：${text}`);
  assert.equal(f.state.connects, 0, "不应尝试建连");
  assert.equal(f.state.runs, 0, "不应执行任务");
  assert.equal(f.context.connectionQueue.active, 1, "占用槽位应释放");
  assert.equal(f.context.tokenStatus.value["account-a"], "failed");
});

test("未被占用时批量任务照常建连执行", async () => {
  const f = fixture({ leasing: false });
  await f.startBatch();
  assert.ok(f.state.connects >= 1, "应尝试建连");
});
