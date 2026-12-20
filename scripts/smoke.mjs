const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
if (!username || !password) throw new Error("请在环境变量中提供测试账号配置");
const base = "http://127.0.0.1:3000";
async function j(path, init) {
  const res = await fetch(base + path, init);
  await res.body?.cancel();
  if (!res.ok) process.exitCode = 1;
  return res.status;
}
console.log("login:", JSON.stringify(await j("/api/v1/auth/login", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ username, password }),
})));
console.log("healthz:", JSON.stringify(await j("/api/v1/healthz")));
console.log("readyz:", JSON.stringify(await j("/api/v1/readyz")));
