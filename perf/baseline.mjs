#!/usr/bin/env node
/**
 * 单请求基线：每次只发一个请求、串行等待，用来看"服务端纯处理时间"。
 * 压测脚本量的是混合了排队与并发的端到端时间；两者对比可以区分
 * "服务端慢"和"客户端排队/CPU 争抢"。
 *
 * 用法：node perf/baseline.mjs [--samples 20] [--device-code PERF-01]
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
const samples = Number(arg("samples", "20"));
const deviceKey = process.env.DEVICE_KEY ?? "";
const deviceCode = arg("device-code", process.env.DEVICE_CODE ?? "PERF-01");

const now = () => Number(process.hrtime.bigint()) / 1e6;

async function timed(fn) {
  const t = now();
  const res = await fn();
  const ms = now() - t;
  return { ms, status: res.status, body: await res.json().catch(() => null) };
}

function pct(arr, p) {
  const s = arr.slice().sort((a, b) => a - b);
  return Number(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(2));
}

function summary(name, lat, okCount, total) {
  return {
    scenario: name,
    samples: total,
    ok: okCount,
    avgMs: Number((lat.reduce((a, b) => a + b, 0) / (lat.length || 1)).toFixed(2)),
    p50Ms: pct(lat, 50),
    p95Ms: pct(lat, 95),
    minMs: Number(Math.min(...lat).toFixed(2)),
    maxMs: Number(Math.max(...lat).toFixed(2)),
  };
}

const out = [];

// 1) 登录：scrypt 校验，CPU 密集
{
  const lat = [];
  let ok = 0;
  for (let i = 0; i < samples; i++) {
    const r = await timed(() =>
      fetch(base + "/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      }),
    );
    if (r.status === 200) ok++;
    lat.push(r.ms);
    if (i === 0) globalThis.__token = r.body?.data?.token;
  }
  out.push(summary("login(c1)", lat, ok, samples));
}

const token = globalThis.__token;
const auth = { authorization: "Bearer " + token };

// 2) 控制面：设备列表
{
  const lat = [];
  let ok = 0;
  for (let i = 0; i < samples; i++) {
    const r = await timed(() => fetch(base + "/devices?page=1&pageSize=20", { headers: auth }));
    if (r.status === 200) ok++;
    lat.push(r.ms);
  }
  out.push(summary("control(c1)", lat, ok, samples));
}

// 3) 遥测分桶查询
{
  const lat = [];
  let ok = 0;
  const from = new Date(Date.now() - 3600e3).toISOString();
  for (let i = 0; i < samples; i++) {
    const to = new Date().toISOString();
    const url = `${base}/telemetry?deviceId=${deviceCode}&interval=5m&from=${from}&to=${to}`;
    const r = await timed(() => fetch(url, { headers: auth }));
    if (r.status === 200) ok++;
    lat.push(r.ms);
  }
  out.push(summary("query(c1)", lat, ok, samples));
}

// 4) 上报：写入 + MQ 发布（需要设备密钥）
if (deviceKey) {
  const lat = [];
  let ok = 0;
  for (let i = 0; i < samples; i++) {
    const payload = {
      eventId: `base-${Date.now()}-${i}-${Math.random().toString(16).slice(2, 8)}`,
      ts: new Date().toISOString(),
      metrics: { temp: 20 + Math.random() * 10, humidity: 40 + Math.random() * 20, co2: 500 + Math.random() * 600, pm25: Math.random() * 100 },
    };
    const r = await timed(() =>
      fetch(base + "/ingest", { method: "POST", headers: { "content-type": "application/json", "x-device-key": deviceKey }, body: JSON.stringify(payload) }),
    );
    if (r.status === 202) ok++;
    lat.push(r.ms);
  }
  out.push(summary("ingest(c1)", lat, ok, samples));
} else {
  out.push({ scenario: "ingest(c1)", skipped: "缺少 环境变量 DEVICE_KEY，跳过" });
}

console.log(JSON.stringify(out, null, 2));
const file = `private/perf/results/baseline-${Date.now()}.json`;
fs.mkdirSync("private/perf/results", { recursive: true });
fs.writeFileSync(file, JSON.stringify({ target: TARGET, at: new Date().toISOString(), results: out }, null, 2));
console.log("已写入 " + file);
