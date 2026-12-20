/** 固定种子的伪随机数，保证同一场景可复现 */
export class Rng {
  private state: number;
  constructor(seed = 42) {
    this.state = seed >>> 0;
  }
  next(): number {
    this.state = (this.state * 1664525 + 1013904223) >>> 0;
    return this.state / 4294967296;
  }
  normal(mean: number, sd: number): number {
    const u1 = Math.max(this.next(), 1e-9);
    const u2 = this.next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * sd;
  }
  int(min: number, max: number): number {
    return Math.floor(min + this.next() * (max - min + 1));
  }
  pick<T>(items: T[]): T {
    return items[this.int(0, items.length - 1)];
  }
}

/**
 * 环境模型：温度、湿度、CO₂、PM2.5 各自带正弦日周期 + 噪声，
 * 并可注入异常（尖峰 / 卡死 / 掉线），用于验证告警链路。
 */
export interface Sample { temp: number; humidity: number; co2: number; pm25: number }

export function sampleMetrics(rng: Rng, hourOfDay: number, roomBias: number, spike: boolean): Sample {
  const dayWave = Math.sin(((hourOfDay - 6) / 24) * 2 * Math.PI);
  const occupancy = Math.max(0, Math.sin(((hourOfDay - 8) / 10) * 2 * Math.PI));
  const temp = rng.normal(23 + 3 * dayWave + roomBias, 0.6);
  const humidity = 50 + 12 * dayWave + rng.normal(0, 3);
  const co2 = 520 + 700 * occupancy + roomBias * 40 + rng.normal(0, 40);
  const pm25 = 18 + 12 * Math.max(0, dayWave) + rng.normal(0, 4);
  if (spike) {
    return {
      temp: Math.round((temp + 6) * 100) / 100,
      humidity: Math.round(Math.min(100, humidity + 15) * 100) / 100,
      co2: Math.round(co2 + 1200),
      pm25: Math.round((pm25 + 120) * 100) / 100,
    };
  }
  return {
    temp: Math.round(temp * 100) / 100,
    humidity: Math.round(Math.max(0, Math.min(100, humidity)) * 100) / 100,
    co2: Math.round(Math.max(350, co2)),
    pm25: Math.round(Math.max(0, pm25) * 100) / 100,
  };
}
