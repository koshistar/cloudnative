/** 环境变量读取，带默认值；缺失关键配置时直接抛错，避免运行期才发现 */
export const env = {
  str(key: string, fallback?: string): string {
    const v = process.env[key];
    if (v !== undefined && v !== "") return v;
    if (fallback !== undefined) return fallback;
    throw new Error(`缺少必需的环境变量: ${key}`);
  },
  int(key: string, fallback: number): number {
    const v = process.env[key];
    if (!v) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  },
  bool(key: string, fallback = false): boolean {
    const v = process.env[key];
    if (v === undefined) return fallback;
    return ["1", "true", "yes", "on"].includes(v.toLowerCase());
  },
};

export const mongoUri = () => env.str("MONGO_URI");
export const rabbitUrl = () => env.str("RABBITMQ_URL");
export const redisUrl = () => env.str("REDIS_URL", "redis://localhost:6379");
