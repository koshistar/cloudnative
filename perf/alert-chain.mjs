#!/usr/bin/env node
/**
 * S5 告警链路压测：开 S1 上报洪峰的同时观察告警判定链路。
 *
 * 观察指标：
 *   - 判定吞吐：alerts 集合在压测窗口内新增多少条（同一规则同一设备应只建 1 条）
 *   - 重复告警数：同 (ruleId, deviceId, status=open) 组合超过 1 条即为重复（应为 0）
 *   - 队列积压：q.alert.eval 的长度（通过 RabbitMQ 管理 API 读取），结束后应回落到 0
 *   - DLQ 深度：q.alert.eval.dlq 应为 0
 *
 * 用法：
 *   node perf/alert-chain.mjs --device-code PERF-01 --concurrency 30 --duration 30
 *   管理接口地址由 RABBIT_MGMT 指定，账号从环境变量读取。
 */
import fs from "node:fs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
if (!username || !password) throw new Error("请在环境变量中提供测试账号配置");
const TARGET = new URL(arg("target", process.env.API_BASE ?? "http://127.0.0.1:3000")).origin;
const base = TARGET + "/api/v1";
const deviceKey = process.env.DEVICE_KEY ?? "";
const deviceCode = arg("device-code", process.env.DEVICE_CODE ?? "PERF-01");
const concurrency = Number(arg("concurrency", "30"));
const durationSec = Number(arg("duration", "30"));
const settleSec = Number(arg("settle", "240"));
// 默认规则的最长持续时长是 300s（湿度），但压测只触发 temp/co2（60s/120s）。
// 这里给一个最短观察期，避免"还没到 durationSec 就判定稳定为 0"的假阴性。
const minSettleSec = Number(arg("min-settle", "150"));
const mgmt = arg("rabbit", process.env.RABBIT_MGMT ?? "http://localhost:15672");
const { RABBITMQ_DEFAULT_USER: user, RABBITMQ_DEFAULT_PASS: pass } = process.env;
if (!user || !pass) throw new Error("请设置 RabbitMQ 管理接口凭据");
const mgmtAuth = "Basic " + Buffer.from(user + ":" + pass).toString("base64");

if (!deviceKey) {
  console.error("需要 环境变量 DEVICE_KEY");
  process.exit(1);
}

async function login() {
  const r = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const j = await r.json();
  return j.data.token;
}

async function queueDepth(name) {
  try {
    const r = await fetch(`${mgmt}/api/queues/%2F/${encodeURIComponent(name)}`, { headers: { authorization: mgmtAuth } });
    if (!r.ok) return null;
    const j = await r.json();
    return { messages: j.messages ?? 0, ready: j.messages_ready ?? 0, consumers: j.consumers ?? 0, ack: j.message_stats?.ack ?? 0 };
  } catch {
    return null;
  }
}

/**
 * 拉全部未恢复告警（pageSize 上限 100，必须分页）。
 * 注意：接口对 pageSize>100 返回 400，早期版本直接拿单页结果导致恒为 0，别改回去。
 */
async function openAlertGroups(token) {
  const items = [];
  for (let page = 1; page <= 20; page++) {
    const r = await fetch(`${base}/alerts?page=${page}&pageSize=100&status=open`, { headers: { authorization: "Bearer " + token } });
    if (!r.ok) break;
    const j = await r.json();
    const batch = j?.data?.items ?? [];
    items.push(...batch);
    if (items.length >= (j?.data?.total ?? 0) || batch.length < 100) break;
  }
  const groups = new Map();
  for (const a of items) {
    const k = `${a.ruleId}|${a.deviceId}`;
    groups.set(k, (groups.get(k) ?? 0) + 1);
  }
  const mine = items.filter((a) => a.deviceId === deviceCode);
  const myGroups = new Map();
  for (const a of mine) myGroups.set(a.ruleId, (myGroups.get(a.ruleId) ?? 0) + 1);
  const dup = [...myGroups.values()].filter((n) => n > 1).length;
  return {
    total: mine.length,
    groups: myGroups.size,
    duplicated: dup,
    byRule: Object.fromEntries([...myGroups].map(([k, v]) => [items.find((a) => a.ruleId === k)?.ruleName ?? k, v])),
  };
}

/** 把该设备的 open 告警全部 resolve，保证每轮基线为 0 */
async function resetDeviceAlerts(token) {
  const r = await fetch(`${base}/alerts?page=1&pageSize=100&status=open`, { headers: { authorization: "Bearer " + token } });
  const j = await r.json();
  const mine = (j?.data?.items ?? []).filter((a) => a.deviceId === deviceCode);
  for (const a of mine) {
    await fetch(`${base}/alerts/${a.id}/resolve`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: "{}" });
  }
  return mine.length;
}

const token = await login();
if (process.argv.includes("--reset")) {
  const n = await resetDeviceAlerts(token);
  console.log(`[s5] 已清理 ${deviceCode} 的 ${n} 条未恢复告警`);
  await new Promise((r) => setTimeout(r, 2000));
}
const before = await openAlertGroups(token);
const q0 = await queueDepth("q.alert.eval");
const dlq0 = await queueDepth("q.alert.eval.dlq");
console.log(`[s5] 起始：open 告警 ${before.total} 条 / 组合 ${before.groups} / 重复 ${before.duplicated}；q.alert.eval=${q0?.messages ?? "?"} DLQ=${dlq0?.messages ?? "?"}`);

// 上报洪峰：故意全部越界（temp 40 > 阈值 32），让判定链路满载
let sent = 0, ok = 0;
const deadline = Date.now() + durationSec * 1000;
async function worker() {
  while (Date.now() < deadline) {
    const payload = {
      eventId: `s5-${Date.now()}-${sent}-${Math.random().toString(16).slice(2, 8)}`,
      ts: new Date().toISOString(),
      metrics: { temp: 40 + Math.random() * 5, humidity: 50, co2: 1500, pm25: 20 },
    };
    sent++;
    try {
      const r = await fetch(base + "/ingest", {
        method: "POST",
        headers: { "content-type": "application/json", "x-device-key": deviceKey },
        body: JSON.stringify(payload),
      });
      if (r.status === 202) ok++;
    } catch { /* 忽略单次失败 */ }
  }
}
const t0 = Date.now();
await Promise.all(Array.from({ length: concurrency }, worker));
const elapsed = (Date.now() - t0) / 1000;

// 峰值队列深度：压测刚结束立刻采样
const qPeak = await queueDepth("q.alert.eval");
// 等队列消费完（最多 30 秒）
let drained = null;
for (let i = 0; i < 30; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  drained = await queueDepth("q.alert.eval");
  if (!drained || drained.messages === 0) break;
}

// 关键：告警不是立刻产生的。默认规则带 durationSec（温度 60s / CO₂ 120s），
// 必须持续越界满时长才会建单；冷却窗口 cooldownSec 又是 300s 起。
// 所以这里要等"告警数不再增长"再采样，否则会误判成 0 条。
let after = await openAlertGroups(token);
let stableRounds = 0;
let waited = 0;
const pollMs = 15000;
while (waited < settleSec * 1000) {
  await new Promise((r) => setTimeout(r, pollMs));
  waited += pollMs;
  const cur = await openAlertGroups(token);
  if (cur.total === after.total && cur.groups === after.groups) stableRounds++;
  else stableRounds = 0;
  after = cur;
  if (waited >= minSettleSec * 1000 && stableRounds >= 2) break; // 过了最短观察期且连续 2 轮不变才算稳定
}
const dlq1 = await queueDepth("q.alert.eval.dlq");

const result = {
  scenario: "alert-chain(S5)",
  deviceCode,
  concurrency,
  durationSec: Number(elapsed.toFixed(2)),
  ingest: { sent, ok, qps: Number((ok / elapsed).toFixed(1)) },
  queue: {
    before: q0?.messages ?? null,
    atStop: qPeak?.messages ?? null,
    drained: drained?.messages ?? null,
    drainedAfterSec: drained ? null : "30+",
    consumers: drained?.consumers ?? q0?.consumers ?? null,
    dlqBefore: dlq0?.messages ?? null,
    dlqAfter: dlq1?.messages ?? null,
    totalAcked: drained?.ack ?? null,
  },
  settle: { waitedSec: Number((waited / 1000).toFixed(0)), pollMs },
  alerts: {
    openBefore: before.total,
    openAfter: after.total,
    newGroups: after.groups - before.groups,
    duplicatedAfter: after.duplicated,
    duplicatedBefore: before.duplicated,
  },
  pass: {
    noDuplicate: after.duplicated === 0,
    dlqEmpty: dlq1?.messages === 0,
    queueDrained: (drained?.messages ?? 1) === 0,
  },
  timestamp: new Date().toISOString(),
};

console.log(JSON.stringify(result, null, 2));
fs.mkdirSync("private/perf/results", { recursive: true });
const file = `private/perf/results/alert-chain-${Date.now()}.json`;
fs.writeFileSync(file, JSON.stringify(result, null, 2));
console.log("已写入 " + file);
