// 在初始化过默认规则的测试环境运行。使用独立设备，检查 HTTP、推送、告警与聚合是否一致。
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

const base = process.env.API_BASE ?? "http://127.0.0.1:3000";
const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
assert.ok(username && password, "请从环境变量提供测试管理员的登录信息");

async function api(path, headers, body, status = 200) {
  const res = await fetch(base + "/api/v1" + path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(res.status, status, path);
  return (await res.json()).data;
}

const { token } = await api("/auth/login", {}, { username, password });
const auth = { authorization: "Bearer " + token };
const code = "CHECK-" + randomUUID().slice(0, 8).toUpperCase();
const { apiKey } = await api("/devices", auth, {
  code, name: "上报一致性测试", type: "combo", location: { building: "实验楼", floor: 1, room: "101" },
}, 201);
const headers = { "x-device-key": apiKey };
const ws = new WebSocket(base.replace(/^http/, "ws") + "/ws?token=" + encodeURIComponent(token));
const readings = [];
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WebSocket 连接超时")), 5000);
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.event === "connected") { clearTimeout(timer); resolve(); }
      if (msg.event === "telemetry.batch") {
        for (const item of msg.data) if (item.deviceId === code) readings.push(item.metrics.pm25);
      }
    };
  });

  const sample = (pm25, age = 0) => ({
    eventId: randomUUID(), ts: new Date(Date.now() - age).toISOString(), metrics: { pm25 },
  });
  const old = sample(180, 11 * 60000);
  const first = sample(20, 1000);
  const duplicate = { ...first, metrics: { pm25: 190 } };
  const expired = await api("/ingest", headers, old, 202);
  assert.deepEqual(expired, { accepted: 0, duplicated: 0, rejected: 1 });
  const status = (await api("/devices/" + code, auth)).status;
  await api("/ingest", headers, first, 202);
  await wait(650);
  const mixed = await api("/ingest/batch", headers, { items: [sample(30), duplicate, old] }, 202);
  assert.deepEqual(mixed, { accepted: 1, duplicated: 1, rejected: 1 });
  await wait(650);
  await api("/ingest", headers, duplicate, 202);
  await wait(1000);
  const latest = (await api("/telemetry/latest?deviceIds=" + code, auth))[0].metrics.pm25;
  const alerts = (await api("/alerts?deviceId=" + code, auth)).total;
  const trend = await api("/stats/trend?metric=pm25&deviceId=" + code, auth);
  console.log({ status, mixed, readings, latest, alerts, trend });
  assert.equal(status, "offline");
  assert.deepEqual(readings, [20, 30]);
  assert.equal(latest, 30);
  assert.equal(alerts, 0);
  assert.ok(trend.length && trend.every(p => p.value >= 20 && p.value <= 30));
  await api("/ingest/batch", headers, { items: [] }, 400);
  await api("/ingest/batch", headers, { items: Array(201).fill(first) }, 400);
  console.log("上报一致性与批次数量边界通过");
} finally {
  ws.close();
}
