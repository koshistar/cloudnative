import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";
import { DEVICE_STATUSES, DEVICE_TYPES, type DeviceStatus, type DeviceType } from "@lab/shared";

export type DeviceDocument = HydratedDocument<Device>;

@Schema({ collection: "devices", timestamps: true })
export class Device {
  @Prop({ required: true, unique: true, index: true })
  code: string;

  @Prop({ required: true })
  name: string;

  @Prop({ type: Object, required: true })
  location: { building: string; floor?: number; room: string };

  @Prop({ required: true, enum: DEVICE_TYPES })
  type: DeviceType;

  @Prop({ required: true, enum: DEVICE_STATUSES, default: "offline" })
  status: DeviceStatus;

  @Prop({ type: [String], default: [] })
  tags: string[];

  /** 只存 SHA-256(pepper + key)，明文仅在创建/轮换时返回一次 */
  @Prop({ required: true })
  apiKeyHash: string;

  @Prop({ type: Date })
  lastSeenAt?: Date;
}

export const DeviceSchema = SchemaFactory.createForClass(Device);
DeviceSchema.index({ status: 1, lastSeenAt: 1 });
