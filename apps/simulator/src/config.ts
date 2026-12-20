/** 模拟器配置全部走环境变量，便于压测时由脚本动态调整 */
export interface SimConfig {
  /** 控制面地址：登录、创建设备、查询设备列表都走网关 */
  gatewayUrl: string;
  /** 数据面地址：遥测上报。默认与 gatewayUrl 相同；压测时可指向 device-service 直连以绕过网关 */
  ingestUrl: string;
  adminUser: string;
  adminPassword: string;
  deviceCount: number;
  intervalMs: number;
  batchSize: number;
  anomalyRate: number;
  codePrefix: string;
}

export function loadConfig(): SimConfig {
  const { ADMIN_USERNAME: adminUser, ADMIN_PASSWORD: adminPassword } = process.env;
  if (!adminUser || !adminPassword) throw new Error("缺少模拟器登录配置");
  const gatewayUrl = (process.env.SIM_GATEWAY ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
  return {
    gatewayUrl,
    // INGEST_BASE_URL 未设置时回落到网关；设置了就直连 device-service
    ingestUrl: (process.env.INGEST_BASE_URL ?? gatewayUrl).replace(/\/+$/, ""),
    adminUser,
    adminPassword,
    deviceCount: Number(process.env.SIM_DEVICES ?? 10),
    intervalMs: Number(process.env.SIM_INTERVAL_MS ?? 2000),
    batchSize: Math.max(1, Number(process.env.SIM_BATCH ?? 1)),
    anomalyRate: Number(process.env.SIM_ANOMALY_RATE ?? 0.02),
    codePrefix: process.env.SIM_CODE_PREFIX ?? "SIM",
  };
}
