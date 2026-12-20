import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { DEVICE_TYPES, type DeviceStatus, type DeviceType } from "../constants";

export class DeviceLocationDto {
  @IsString() @MinLength(1) building: string;
  @IsOptional() @IsInt() @Min(-5) @Max(200) floor?: number;
  @IsString() @MinLength(1) room: string;
}

export class CreateDeviceDto {
  @IsString()
  @Matches(/^[A-Za-z0-9-]{3,32}$/, { message: "设备编号只能包含字母、数字和短横线，长度 3-32" })
  code: string;

  @IsString() @MinLength(1) @MaxLength(64) name: string;

  @ValidateNested()
  @Type(() => DeviceLocationDto)
  location: DeviceLocationDto;

  @IsEnum(DEVICE_TYPES, { message: `type 必须是以下之一：${DEVICE_TYPES.join(", ")}` }) type: DeviceType;

  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

export class UpdateDeviceDto {
  @IsOptional() @IsString() @MaxLength(64) name?: string;
  @IsOptional() @ValidateNested() @Type(() => DeviceLocationDto) location?: DeviceLocationDto;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsBoolean() disabled?: boolean;
}

export class DeviceQueryDto {
  @IsOptional() @IsString() status?: DeviceStatus;
  @IsOptional() @IsString() keyword?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export interface DeviceView {
  id: string;
  code: string;
  name: string;
  location: { building: string; floor?: number; room: string };
  type: DeviceType;
  status: DeviceStatus;
  tags: string[];
  lastSeenAt?: string;
  createdAt: string;
}

/** 新建设备的返回：明文密钥只出现这一次 */
export interface DeviceCreatedResult {
  device: DeviceView;
  apiKey: string;
}
