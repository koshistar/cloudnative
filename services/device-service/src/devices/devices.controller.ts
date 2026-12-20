import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { DevicesService } from "./devices.service";
// DTO 必须值导入，type-only 导入会让 emitDecoratorMetadata 退化为 Function，
// ValidationPipe 拿不到类定义就静默跳过校验。纯类型仍可保留 type 前缀。
import {
  CreateDeviceDto,
  DeviceQueryDto,
  UpdateDeviceDto,
  type DeviceCreatedResult,
  type DeviceView,
} from "@lab/shared";

@Controller("devices")
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  list(@Query() q: DeviceQueryDto) {
    return this.devices.list(q);
  }

  @Post()
  create(@Body() dto: CreateDeviceDto): Promise<DeviceCreatedResult> {
    return this.devices.create(dto);
  }

  @Get(":code")
  detail(@Param("code") code: string): Promise<DeviceView> {
    return this.devices.findByCode(code);
  }

  @Patch(":code")
  update(@Param("code") code: string, @Body() dto: UpdateDeviceDto): Promise<DeviceView> {
    return this.devices.update(code, dto);
  }

  @Post(":code/rotate-key")
  rotate(@Param("code") code: string) {
    return this.devices.rotateKey(code);
  }

  @Delete(":code")
  disable(@Param("code") code: string) {
    return this.devices.disable(code);
  }
}
