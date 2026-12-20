import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { METRIC_KEYS, type MetricKey } from "../constants";

export class MetricsDto {
  @IsOptional() @IsNumber() @Min(-40) @Max(85) temp?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) humidity?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(5000) co2?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1000) pm25?: number;
}

export class IngestItemDto {
  /** 幂等键，全链路复用；客户端生成 UUID */
  @IsString() @Matches(/^[A-Za-z0-9-]{8,64}$/, { message: "eventId 需为 8-64 位 UUID 风格字符串" })
  eventId: string;

  /** 设备采集时间，允许与服务端相差 ±10 分钟 */
  @IsDateString({}, { message: "ts 需为 ISO-8601 时间字符串" })
  ts: string;

  @IsObject()
  @ValidateNested()
  @Type(() => MetricsDto)
  metrics: MetricsDto;
}

export class IngestBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => IngestItemDto)
  items: IngestItemDto[];
}

export class TelemetryQueryDto {
  @IsString() deviceId: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  /** 聚合粒度：1m / 5m / 15m / 1h / 1d */
  @IsOptional() @IsIn(["1m", "5m", "15m", "1h", "1d"]) interval?: string;
  /** 逗号分隔的指标名 */
  @IsOptional() @IsString() metrics?: string;
  @IsOptional() @Type(() => Number) @Min(1) @Max(5000) limit?: number;
}

export interface TelemetryPoint {
  ts: string;
  temp?: number | null;
  humidity?: number | null;
  co2?: number | null;
  pm25?: number | null;
}

export interface LatestReading {
  deviceId: string;
  ts: string;
  metrics: Partial<Record<MetricKey, number>>;
  status?: string;
}

export const parseMetricList = (raw?: string): MetricKey[] => {
  if (!raw) return [...METRIC_KEYS];
  const list = raw.split(",").map((s) => s.trim()).filter((s): s is MetricKey => (METRIC_KEYS as readonly string[]).includes(s));
  return list.length ? list : [...METRIC_KEYS];
};
