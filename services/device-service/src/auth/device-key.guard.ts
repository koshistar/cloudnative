import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Device } from "../schemas/device.schema";
import { ApiError } from "@lab/shared";
import { hashDeviceKey } from "../common/hash";

/** 设备接入鉴权：X-Device-Key 明文 -> SHA-256(pepper+key) 比对 */
@Injectable()
export class DeviceKeyGuard implements CanActivate {
  constructor(@InjectModel(Device.name) private readonly deviceModel: Model<Device>) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req: any = context.switchToHttp().getRequest();
    const key = req.headers["x-device-key"];
    if (!key || typeof key !== "string") throw ApiError.deviceKeyInvalid();
    const hash = hashDeviceKey(key);
    const device = await this.deviceModel.findOne({ apiKeyHash: hash }).lean();
    if (!device) throw ApiError.deviceKeyInvalid();
    if (device.status === "disabled") throw ApiError.forbidden("设备已停用");
    req.device = device;
    return true;
  }
}
