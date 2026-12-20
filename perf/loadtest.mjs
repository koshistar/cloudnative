#!/usr/bin/env node
/**
 * 使用 Node 原生 HTTP 客户端并发测试网关接口。
 * 场景：
 *   ingest   设备遥测上报（POST /api/v1/ingest，通过设备密钥鉴权）
 *   query    遥测查询（GET /api/v1/telemetry）
 *   control  控制面查询（GET /api/v1/devices）
 *
 * 用法：
 *   node perf/loadtest.mjs --target http://localhost:3000 --scenario ingest \
 *        --concurrency 50 --duration 30 --device-code lab-001
 *   node perf/loadtest.mjs --scenario login --target http://localhost:3000 --concurrency 20 --duration 20
 *
 * 输出：吞吐 QPS、成功率、P50/P90/P95/P99、错误码分布，并写入 private/perf/results/
 */
import http from "node:http";
import https from "node:https";
import { URL } from "node:url";
import fs from "node:fs";
import path from "node:path";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const TARGET = new URL(arg("target", process.env.API_BASE ?? "http://127.0.0.1:3000")).origin;
const scenario = arg("scenario", "control");
const concurrency = Number(arg("concurrency", "20"));
const durationSec = Number(arg("duration", "20"));
const deviceKey = process.env.DEVICE_KEY ?? "";
const deviceCode = arg("device-code", process.env.DEVICE_CODE ?? "lab-001");
const token = process.env.TOKEN ?? "";

const username = process.env.ADMIN_USERNAME;
const password = process.env.ADMIN_PASSWORD;
if (scenario === "login" && (!username || !password)) {
  console.error("登录压测需要设置 ADMIN_USERNAME 和 ADMIN_PASSWORD 环境变量");
  process.exit(1);
}

if (["control", "query"].includes(scenario) && !token) throw new Error("请设置 TOKEN");
const url = new URL(TARGET);
const lib = url.protocol === "https:" ? https : http;
const agent = new lib.Agent({ keepAlive: true, maxSockets: concurrency + 10 });

const stats = { ok: 0, fail: 0, codes: new Map(), latencies: [] };

function record(status, ms, err) {
  if (status >= 200 && status < 300) stats.ok++;
  else stats.fail++;
  stats.codes.set(err || status, (stats.codes.get(err || status) ?? 0) + 1);
  stats.latencies.push(ms);
}

function request(method, pathname, body, headers = {}) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    const req = lib.request(
      { hostname: url.hostname, port: url.port, method, path: pathname, agent, headers: { "content-type": "application/json", ...headers } },
      (res) => {
        res.resume();
        res.on("end", () => {
          const ms = Number(process.hrtime.bigint() - started) / 1e6;
          record(res.statusCode ?? 0, ms, res.statusCode && res.statusCode >= 400 ? String(res.statusCode) : null);
          resolve();
        });
      },
    );
    req.on("error", (e) => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      record(0, ms, e.code || "ERR");
      resolve();
    });
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

let seq = 0;
function makePayload() {
  seq++;
  return {
    eventId: `perf-${Date.now()}-c${concurrency}-${seq}-${Math.random().toString(16).slice(2, 8)}`,
    ts: new Date().toISOString(),
    metrics: {
      temp: 20 + Math.random() * 15,
      humidity: 30 + Math.random() * 40,
      co2: 400 + Math.random() * 1200,
      pm25: Math.random() * 120,
    },
  };
}

const headers = scenario === "ingest" ? { "x-device-key": deviceKey } : token ? { authorization: `Bearer ${token}` } : {};

function task() {
  switch (scenario) {
    case "ingest":
      return request("POST", "/api/v1/ingest", makePayload(), headers);
    case "query":
      return request("GET", `/api/v1/telemetry?deviceId=${deviceCode}&interval=5m&from=${new Date(Date.now() - 3600e3).toISOString()}&to=${new Date().toISOString()}`, null, headers);
    case "login":
      return request("POST", "/api/v1/auth/login", { username, password }, headers);
    default:
      return request("GET", "/api/v1/devices?page=1&pageSize=20", null, headers);
  }
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

async function main() {
  if (!["control", "query", "ingest", "login"].includes(scenario)) throw new Error("未知场景");
  if (!deviceKey && scenario === "ingest") {
    console.error("ingest 场景需要 环境变量 DEVICE_KEY（设备创建时返回的 apiKey）");
    process.exit(1);
  }
  console.log(`[perf] 场景=${scenario} 目标=${TARGET} 并发=${concurrency} 时长=${durationSec}s`);
  const deadline = Date.now() + durationSec * 1000;
  const startedAt = Date.now();

  async function worker() {
    while (Date.now() < deadline) await task();
  }
  await Promise.all(Array.from({ length: concurrency }, worker));

  const elapsed = (Date.now() - startedAt) / 1000;
  const total = stats.ok + stats.fail;
  const sorted = stats.latencies.slice().sort((a, b) => a - b);
  const avg = sorted.reduce((a, b) => a + b, 0) / (sorted.length || 1);
  const result = {
    scenario,
    target: TARGET,
    concurrency,
    durationSec: elapsed,
    total,
    ok: stats.ok,
    fail: stats.fail,
    successRate: Number(((stats.ok / (total || 1)) * 100).toFixed(2)),
    qps: Number((total / elapsed).toFixed(1)),
    latencyMs: {
      avg: Number(avg.toFixed(2)),
      p50: percentile(sorted, 50),
      p90: percentile(sorted, 90),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      max: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
    },
    errorCodes: Object.fromEntries(stats.codes),
    timestamp: new Date().toISOString(),
  };
  console.log(JSON.stringify(result, null, 2));

  const outDir = path.join(process.cwd(), "private", "perf", "results");
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${scenario}-c${concurrency}-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  console.log(`[perf] 结果已写入 ${file}`);
}

main();
