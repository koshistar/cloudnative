import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  ValidateNested,
  IsObject,
} from "class-validator";
import { ALERT_LEVELS, ALERT_STATUSES, METRIC_KEYS, RULE_OPERATORS, type AlertLevel, type AlertStatus, type MetricKey, type RuleOperator } from "../constants";

export class RuleScopeDto {
  /** all=全部设备；type=按设备类型；ids=按设备编号列表 */
  @IsIn(["all", "type", "ids"]) mode: "all" | "type" | "ids";
  @IsOptional() @IsString() deviceType?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) deviceIds?: string[];
}

export class CreateRuleDto {
  @IsString() @MinLength(1) name: string;
  @IsObject() @ValidateNested() @Type(() => RuleScopeDto) scope: RuleScopeDto;
  @IsIn(METRIC_KEYS as unknown as string[]) metric: MetricKey;
  @IsIn(RULE_OPERATORS as unknown as string[]) operator: RuleOperator;
  @IsNumber() threshold: number;
  /** 连续超限持续秒数，0 表示立即触发 */
  @IsOptional() @IsInt() @Min(0) @Max(86400) durationSec?: number;
  @IsEnum(ALERT_LEVELS, { message: `level 必须是以下之一：${ALERT_LEVELS.join(", ")}` }) level: AlertLevel;
  @IsOptional() @IsBoolean() enabled?: boolean;
  /** 抑制窗口，避免刷屏 */
  @IsOptional() @IsInt() @Min(0) @Max(86400) cooldownSec?: number;
}

export class UpdateRuleDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => RuleScopeDto) scope?: RuleScopeDto;
  @IsOptional() @IsIn(METRIC_KEYS as unknown as string[]) metric?: MetricKey;
  @IsOptional() @IsIn(RULE_OPERATORS as unknown as string[]) operator?: RuleOperator;
  @IsOptional() @IsNumber() threshold?: number;
  @IsOptional() @IsInt() @Min(0) durationSec?: number;
  @IsOptional() @IsEnum(ALERT_LEVELS, { message: `level 必须是以下之一：${ALERT_LEVELS.join(", ")}` }) level?: AlertLevel;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsInt() @Min(0) cooldownSec?: number;
}

export class AlertQueryDto {
  @IsOptional() @IsIn(ALERT_LEVELS as unknown as string[]) level?: AlertLevel;
  @IsOptional() @IsIn(ALERT_STATUSES as unknown as string[]) status?: AlertStatus;
  @IsOptional() @IsString() deviceId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export interface RuleView {
  id: string;
  name: string;
  scope: RuleScopeDto;
  metric: MetricKey;
  operator: RuleOperator;
  threshold: number;
  durationSec: number;
  level: AlertLevel;
  enabled: boolean;
  cooldownSec: number;
  createdAt: string;
  updatedAt: string;
}

export interface AlertView {
  id: string;
  ruleId: string;
  ruleName?: string;
  deviceId: string;
  metric: MetricKey;
  value: number;
  threshold: number;
  operator: RuleOperator;
  level: AlertLevel;
  status: AlertStatus;
  firstAt: string;
  lastAt: string;
  count: number;
  ackedBy?: string;
  ackedAt?: string;
}
