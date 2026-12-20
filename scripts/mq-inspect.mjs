
const { RABBITMQ_DEFAULT_USER: user, RABBITMQ_DEFAULT_PASS: pass } = process.env;
if (!user || !pass) throw new Error("请设置 RabbitMQ 管理接口凭据");
const auth = "Basic " + Buffer.from(user + ":" + pass).toString("base64");
const q = await (await fetch("http://127.0.0.1:15672/api/queues", { headers: { authorization: auth } })).json();
for (const it of q) console.log(it.name, "consumers=" + it.consumers, "ready=" + it.messages_ready, "unacked=" + it.messages_unacked, "bindings=" + (it.bindings||[]).map(b => b.source + ":" + b.routing_key).join(","));
const b = await (await fetch("http://127.0.0.1:15672/api/bindings", { headers: { authorization: auth } })).json();
console.log("--- bindings ---");
for (const it of b) if (it.source !== "" || it.destination_type === "queue") console.log(it.source, "->", it.destination_name, "key=" + it.routing_key);
