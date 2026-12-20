import { env } from "@lab/common";
import { createHash, randomBytes } from "node:crypto";

const pepper = env.str("DEVICE_KEY_PEPPER");

/** 生成明文设备密钥，形如 dk_live_<32 hex> */
export const generateDeviceKey = (): string => `dk_live_${randomBytes(16).toString("hex")}`;

export const hashDeviceKey = (plain: string): string =>
  createHash("sha256").update(pepper + plain).digest("hex");
