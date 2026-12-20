import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const cluster = process.argv.includes("--k8s");
const file = cluster ? "private/k8s.env" : ".env";
if (cluster) mkdirSync("private", { recursive: true, mode: 0o700 });

const random = (bytes = 32) => randomBytes(bytes).toString("hex");
const values = {
  MONGO_INITDB_ROOT_USERNAME: random(8),
  MONGO_INITDB_ROOT_PASSWORD: random(),
  RABBITMQ_DEFAULT_USER: random(8),
  RABBITMQ_DEFAULT_PASS: random(),
  JWT_SECRET: random(),
  ADMIN_USERNAME: random(6),
  ADMIN_PASSWORD: random(16),
  DEVICE_KEY_PEPPER: random(),
};
const mongo = cluster ? "mongo" : "127.0.0.1";
const rabbit = cluster ? "rabbitmq" : "127.0.0.1";
values.MONGO_URI = `mongodb://${values.MONGO_INITDB_ROOT_USERNAME}:${values.MONGO_INITDB_ROOT_PASSWORD}@${mongo}:27017/lab?authSource=admin`;
values.RABBITMQ_URL = `amqp://${values.RABBITMQ_DEFAULT_USER}:${values.RABBITMQ_DEFAULT_PASS}@${rabbit}:5672`;

const content = cluster
  ? Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join("")
  : readFileSync(".env.example", "utf8").replace(/^([A-Z_]+)=$/gm, (line, key) =>
      values[key] ? `${key}=${values[key]}` : line);
try {
  writeFileSync(file, content, { flag: "wx", mode: 0o600 });
  console.log(`配置已写入 ${file}，请仅在本地查看并妥善保管。`);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.error(`${file} 已存在，未覆盖现有配置。`);
  process.exitCode = 1;
}
