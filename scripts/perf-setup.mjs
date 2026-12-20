
import { mkdirSync, writeFileSync } from "node:fs";
// 支持指向不同环境：API_BASE=http://127.0.0.1:8080 走集群 web 反代
const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
if (!username || !password) throw new Error("请在环境变量中提供测试账号配置");
const base = (process.env.API_BASE ?? "http://127.0.0.1:3000") + "/api/v1";
const login = await (await fetch(base + "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) })).json();
const token = login.data.token;
const code = "PERF-01";
const list = await (await fetch(base + "/devices?keyword=" + code, { headers: { authorization: "Bearer " + token } })).json();
let key = "";
const exist = (list.data?.items ?? []).find(d => d.code === code);
if (exist) {
  const rot = await (await fetch(base + "/devices/" + code + "/rotate-key", { method: "POST", headers: { authorization: "Bearer " + token } })).json();
  key = rot.data.apiKey;
} else {
  const c = await (await fetch(base + "/devices", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify({ code, name: "压测设备", type: "combo", location: { building: "P", floor: 1, room: "1" } }) })).json();
  key = c.data.apiKey;
}
if (!token || !key) throw new Error("未取得压测凭据");
mkdirSync("private", { recursive: true, mode: 0o700 });
writeFileSync("private/perf.env", `TOKEN=${token}\nDEVICE_KEY=${key}\nDEVICE_CODE=${code}\n`, { mode: 0o600 });
console.log("本次压测配置已写入 private/perf.env");
