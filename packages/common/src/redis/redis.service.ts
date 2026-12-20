import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import Redis from "ioredis";

/**
 * Redis 可选依赖：连接失败时自动降级为进程内 Map，保证单机运行时系统仍可用。
 * 降级状态下多副本会话/限流不一致。
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memory = new Map<string, { value: string; expireAt: number }>();
  private memoryTtl: NodeJS.Timeout | null = null;

  /**
   * 不声明构造参数：Nest 依赖注入需要能在运行时解析参数类型，
   * 而 string 这类基础类型无法作为 provider token，会导致 DI 报
   * "Nest can't resolve dependencies of RedisService"。地址一律在运行时读环境变量。
   */
  private readonly url: string = process.env.REDIS_URL ?? "redis://localhost:6379";

  async onModuleInit() {
    try {
      const client = new Redis(this.url, { lazyConnect: true, maxRetriesPerRequest: 1, retryStrategy: () => null });
      client.on("error", () => { /* 由 set/get 的降级逻辑处理 */ });
      await client.connect();
      this.client = client;
      this.logger.log("Redis 已连接");
    } catch (e: any) {
      this.logger.warn(`Redis 不可用，降级为进程内存储: ${e?.message}`);
      this.client = null;
    }
  }

  async onModuleDestroy() {
    if (this.memoryTtl) clearInterval(this.memoryTtl);
    try { await this.client?.quit(); } catch { /* ignore */ }
  }

  get degraded(): boolean {
    return this.client === null;
  }

  async set(key: string, value: string, ttlSec: number): Promise<void> {
    if (this.client) {
      try {
        await this.client.set(key, value, "EX", ttlSec);
        return;
      } catch { this.client = null; }
    }
    this.memory.set(key, { value, expireAt: Date.now() + ttlSec * 1000 });
    this.startCleaner();
  }

  async get(key: string): Promise<string | null> {
    if (this.client) {
      try { return await this.client.get(key); } catch { this.client = null; }
    }
    const item = this.memory.get(key);
    if (!item) return null;
    if (item.expireAt < Date.now()) { this.memory.delete(key); return null; }
    return item.value;
  }

  /** 幂等去重：SET NX，返回 true 表示首次写入 */
  async setNx(key: string, value: string, ttlSec: number): Promise<boolean> {
    if (this.client) {
      try {
        const res = await this.client.set(key, value, "EX", ttlSec, "NX");
        return res === "OK";
      } catch { this.client = null; }
    }
    const existing = this.memory.get(key);
    if (existing && existing.expireAt >= Date.now()) return false;
    this.memory.set(key, { value, expireAt: Date.now() + ttlSec * 1000 });
    this.startCleaner();
    return true;
  }

  async incrWithTtl(key: string, ttlSec: number): Promise<number> {
    if (this.client) {
      try {
        const v = await this.client.incr(key);
        if (v === 1) await this.client.expire(key, ttlSec);
        return v;
      } catch { this.client = null; }
    }
    const item = this.memory.get(key);
    if (!item || item.expireAt < Date.now()) {
      this.memory.set(key, { value: "1", expireAt: Date.now() + ttlSec * 1000 });
      this.startCleaner();
      return 1;
    }
    const next = Number(item.value) + 1;
    item.value = String(next);
    return next;
  }

  private startCleaner() {
    if (this.memoryTtl) return;
    this.memoryTtl = setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.memory) if (v.expireAt < now) this.memory.delete(k);
    }, 30000);
    this.memoryTtl.unref?.();
  }
}
