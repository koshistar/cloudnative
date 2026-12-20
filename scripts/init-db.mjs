#!/usr/bin/env node
/**
 * 数据库初始化（幂等，可重复执行）：
 *  1) telemetry：eventId 唯一索引（幂等）+ deviceId/ts 查询索引 + 30 天 TTL
 *  2) alerts：未恢复告警唯一索引（规则+设备），聚合模型的基础
 *  3) telemetry_hourly / reports / users / devices 索引
 *  4) 幂等写入默认告警规则（scope 模型）
 *
 * 说明：MongoDB 时序集合不支持唯一索引，为保证 eventId 幂等，
 * telemetry 采用普通集合 + TTL 索引。
 */
import mongoose from "mongoose";

const uri = process.env.MONGO_URI;
if (!uri) throw new Error("请设置 MONGO_URI");

const DEFAULT_RULES = [
  {
    name: "温度过高",
    scope: { mode: "all" },
    metric: "temp",
    operator: "gt",
    threshold: 32,
    durationSec: 60,
    level: "critical",
    cooldownSec: 300,
    enabled: true,
    description: "持续 1 分钟温度超过 32°C，优先排查空调与散热",
  },
  {
    name: "CO₂ 超标",
    scope: { mode: "all" },
    metric: "co2",
    operator: "gt",
    threshold: 1200,
    durationSec: 120,
    level: "warn",
    cooldownSec: 600,
    enabled: true,
    description: "教室 CO₂ 超过 1200ppm 说明通风不足",
  },
  {
    name: "湿度偏低",
    scope: { mode: "all" },
    metric: "humidity",
    operator: "lt",
    threshold: 25,
    durationSec: 300,
    level: "info",
    cooldownSec: 900,
    enabled: true,
    description: "湿度低于 25%RH 易产生静电",
  },
  {
    name: "PM2.5 超标",
    scope: { mode: "all" },
    metric: "pm25",
    operator: "gte",
    threshold: 115,
    durationSec: 0,
    level: "warn",
    cooldownSec: 300,
    enabled: true,
    description: "PM2.5 达到轻度污染阈值",
  },
];

/**
 * 建索引的容错封装。
 * 背景：服务启动时 Mongoose 的 autoIndex 会抢先建索引（如 devices.code 的默认名 code_1），
 * 此时再按自定义名 uk_code 建同键索引会报 "Index already exists with a different name"。
 * 这里把「键相同但名字不同」视为已就绪（索引本身已生效），只记录日志不中断初始化，
 * 保证本脚本在任意启动顺序下都可重复执行。
 */
async function ensureIndex(coll, keys, options = {}, log = null) {
  const keySpec = JSON.stringify(keys);
  const existing = await coll.listIndexes().toArray().catch((err) => {
    // 空库首次启动时集合尚未创建，createIndex 会同时创建集合。
    if (err.code === 26) return [];
    throw err;
  });
  const same = existing.find((ix) => JSON.stringify(ix.key) === keySpec);
  if (same) {
    if (log) console.log(`[init-db] ${coll.collectionName} ${keySpec} 已存在（${same.name}），跳过`);
    return same.name;
  }
  try {
    return await coll.createIndex(keys, options);
  } catch (e) {
    // 85 = IndexOptionsConflict，86 = IndexKeySpecsConflict：并发建索引时的良性冲突
    if (e?.code === 85 || e?.code === 86) {
      console.log(`[init-db] ${coll.collectionName} ${keySpec} 已由其他进程创建，跳过`);
      return null;
    }
    throw e;
  }
}

async function main() {
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 8000 }).asPromise();
  console.log("[init-db] 已连接", conn.name);
  const db = conn.db;

  // ---------- telemetry ----------
  if (!(await db.listCollections({ name: "telemetry" }).toArray()).length) {
    await db.createCollection("telemetry");
    console.log("[init-db] 创建集合 telemetry");
  }
  const telemetry = db.collection("telemetry");
  await ensureIndex(telemetry, { eventId: 1 }, { unique: true, name: "uk_eventId" });
  await ensureIndex(telemetry, { deviceId: 1, ts: -1 }, { name: "idx_device_ts" });
  await ensureIndex(telemetry, { ts: 1 }, { expireAfterSeconds: 30 * 24 * 3600, name: "ttl_ts_30d" });
  console.log("[init-db] telemetry 索引就绪（含 30 天 TTL）");

  // ---------- devices ----------
  const devices = db.collection("devices");
  await ensureIndex(devices, { code: 1 }, { unique: true, name: "uk_code" });
  await ensureIndex(devices, { status: 1, lastSeenAt: 1 }, { name: "idx_status_seen" });

  // ---------- alerts（聚合模型：同规则同设备仅一条未恢复告警） ----------
  const alerts = db.collection("alerts");
  await ensureIndex(
    alerts,
    { ruleId: 1, deviceId: 1, status: 1 },
    { unique: true, partialFilterExpression: { status: "open" }, name: "uk_open_alert" },
  );
  await ensureIndex(alerts, { status: 1, lastAt: -1 }, { name: "idx_status_lastAt" });
  await ensureIndex(alerts, { deviceId: 1, lastAt: -1 }, { name: "idx_device_lastAt" });
  console.log("[init-db] alerts 索引就绪（未恢复告警唯一）");

  // ---------- 其他 ----------
  await ensureIndex(db.collection("users"), { username: 1 }, { unique: true, name: "uk_username" });
  await ensureIndex(db.collection("telemetry_hourly"), { deviceId: 1, hour: -1 }, { unique: true, name: "uk_device_hour" });
  await ensureIndex(db.collection("reports"), { date: 1 }, { unique: true, name: "uk_date" });
  console.log("[init-db] users / telemetry_hourly / reports 索引就绪");

  // ---------- 种子规则 ----------
  const rules = db.collection("rules");
  const count = await rules.countDocuments();
  if (count === 0) {
    const now = new Date();
    await rules.insertMany(DEFAULT_RULES.map((r) => ({ ...r, createdAt: now, updatedAt: now })));
    console.log(`[init-db] 已写入 ${DEFAULT_RULES.length} 条默认规则`);
  } else {
    console.log(`[init-db] 规则已存在 ${count} 条，跳过种子数据`);
  }

  await conn.close();
  console.log("[init-db] 完成");
}

main().catch((e) => {
  console.error("[init-db] 失败:", e?.name, e?.code);
  process.exit(1);
});
