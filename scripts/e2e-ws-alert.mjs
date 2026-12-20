// 依赖初始化时创建的 PM2.5 即时规则，使用独立设备验证推送与日报。
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = process.env.API_BASE ?? "http://127.0.0.1:3000";
const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
assert.ok(username && password, "请从环境变量提供测试账号配置");

async function post(path, headers, body) {
  const res = await fetch(base + "/api/v1" + path, {
    method: "POST", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  assert.ok(res.ok, path + " 返回 " + res.status);
  return (await res.json()).data;
}

const { token } = await post("/auth/login", {}, { username, password });
const auth = { authorization: "Bearer " + token };
const code = "CHECK-WS-" + randomUUID().slice(0, 8).toUpperCase();
const { apiKey } = await post("/devices", auth, {
  code, name: "推送验证节点", type: "combo", location: { building: "实验楼", floor: 1, room: "101" },
});
const ws = new WebSocket(base.replace(/^http/, "ws") + "/ws?token=" + encodeURIComponent(token));
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("未收到测试设备的 PM2.5 告警")), 15000);
    ws.onerror = () => reject(new Error("WebSocket 连接失败"));
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.event === "connected") {
        const item = { eventId: randomUUID(), ts: new Date().toISOString(), metrics: { pm25: 150 } };
        post("/ingest/batch", { "x-device-key": apiKey }, { items: [item] })
          .then(result => assert.equal(result.accepted, 1)).catch(reject);
      }
      if (msg.event === "alert.created" && msg.data.deviceId === code && msg.data.metric === "pm25") {
        clearTimeout(timer);
        resolve();
      }
    };
  });
  console.log("已收到测试设备的 alert.created 推送");
} finally {
  ws.close();
}

const report = await post("/reports/daily?force=true", auth, {});
assert.ok(["llm", "template"].includes(report.generatedBy));
assert.ok(report.markdown?.length);
console.log("日报生成通过", report.generatedBy);
