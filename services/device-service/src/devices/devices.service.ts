import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import {
  ApiError,
  type CreateDeviceDto,
  type DeviceCreatedResult,
  type DeviceQueryDto,
  type DeviceView,
  type UpdateDeviceDto,
  OFFLINE_THRESHOLD_SEC,
} from "@lab/shared";
import { Device, DeviceDocument } from "../schemas/device.schema";
import { generateDeviceKey, hashDeviceKey } from "../common/hash";
import { EXCHANGES, ROUTING_KEYS } from "@lab/shared";
import { RabbitService, getTraceId } from "@lab/common";

@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(
    @InjectModel(Device.name) private readonly model: Model<DeviceDocument>,
    private readonly rabbit: RabbitService,
  ) {}

  /** 状态变更事件：供网关通过 WebSocket 推送到前端 */
  private publishStatus(code: string, status: string) {
    if (!this.rabbit.isReady()) return;
    this.rabbit
      .publish(EXCHANGES.EVENTS, ROUTING_KEYS.DEVICE_STATUS, { deviceId: code, status, at: new Date().toISOString() }, `status-${code}-${Date.now()}`, getTraceId())
      .catch(() => undefined);
  }

  private toView(d: any): DeviceView {
    return {
      id: String(d._id),
      code: d.code,
      name: d.name,
      location: d.location,
      type: d.type,
      status: d.status,
      tags: d.tags ?? [],
      lastSeenAt: d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : undefined,
      createdAt: new Date(d.createdAt ?? Date.now()).toISOString(),
    };
  }

  async list(q: DeviceQueryDto): Promise<{ items: DeviceView[]; total: number; page: number; pageSize: number }> {
    const page = q.page ?? 1;
    const pageSize = Math.min(q.pageSize ?? 20, 100);
    const filter: any = {};
    if (q.status) filter.status = q.status;
    if (q.keyword) {
      const re = new RegExp(q.keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ code: re }, { name: re }];
    }
    const [docs, total] = await Promise.all([
      this.model.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
      this.model.countDocuments(filter),
    ]);
    return { items: docs.map((d) => this.toView(d)), total, page, pageSize };
  }

  async findByCode(code: string): Promise<DeviceView> {
    const d = await this.model.findOne({ code }).lean();
    if (!d) throw ApiError.notFound(`设备 ${code} 不存在`);
    return this.toView(d);
  }

  async create(dto: CreateDeviceDto): Promise<DeviceCreatedResult> {
    const exists = await this.model.findOne({ code: dto.code }).lean();
    if (exists) throw ApiError.conflict(`设备编号 ${dto.code} 已存在`);
    const apiKey = generateDeviceKey();
    const doc = await this.model.create({
      code: dto.code,
      name: dto.name,
      location: dto.location,
      type: dto.type,
      tags: dto.tags ?? [],
      status: "offline",
      apiKeyHash: hashDeviceKey(apiKey),
    });
    this.logger.log(`新建设备 ${dto.code}`);
    return { device: this.toView(doc.toObject()), apiKey };
  }

  async update(code: string, dto: UpdateDeviceDto): Promise<DeviceView> {
    const doc = await this.model.findOne({ code });
    if (!doc) throw ApiError.notFound(`设备 ${code} 不存在`);
    if (dto.name !== undefined) doc.name = dto.name;
    if (dto.location !== undefined) doc.location = dto.location as any;
    if (dto.tags !== undefined) doc.tags = dto.tags;
    if (dto.disabled !== undefined) doc.status = dto.disabled ? "disabled" : doc.status === "disabled" ? "offline" : doc.status;
    await doc.save();
    return this.toView(doc.toObject());
  }

  async rotateKey(code: string): Promise<{ apiKey: string }> {
    const doc = await this.model.findOne({ code });
    if (!doc) throw ApiError.notFound(`设备 ${code} 不存在`);
    const apiKey = generateDeviceKey();
    doc.apiKeyHash = hashDeviceKey(apiKey);
    await doc.save();
    this.logger.log(`设备 ${code} 密钥已轮换`);
    return { apiKey };
  }

  async disable(code: string): Promise<{ ok: true }> {
    const doc = await this.model.findOne({ code });
    if (!doc) throw ApiError.notFound(`设备 ${code} 不存在`);
    doc.status = "disabled";
    await doc.save();
    return { ok: true };
  }

  async touch(code: string): Promise<void> {
    const res = await this.model.updateOne(
      { code, status: { $ne: "online" } },
      { $set: { lastSeenAt: new Date(), status: "online" } },
    );
    if (res.modifiedCount > 0) this.publishStatus(code, "online");
    else await this.model.updateOne({ code }, { $set: { lastSeenAt: new Date() } });
  }

  /** 离线扫描：超过阈值未上报的设备标 offline（不写 disabled） */
  async scanOffline(): Promise<number> {
    const deadline = new Date(Date.now() - OFFLINE_THRESHOLD_SEC * 1000);
    const stale = await this.model.find({ status: "online", lastSeenAt: { $lt: deadline } }, { code: 1 }).lean();
    if (!stale.length) return 0;
    await this.model.updateMany(
      { code: { $in: stale.map((d) => d.code) } },
      { $set: { status: "offline" } },
    );
    for (const d of stale) this.publishStatus(d.code, "offline");
    return stale.length;
  }

  /**
   * 把设备标识统一解析成 code。
   * 遥测文档的 deviceId 存的是业务编号 code（不是 ObjectId），但列表接口对外给的是 id，
   * 前端拿 id 查历史曲线就会一条都查不到。这里同时接受两种写法：
   * - 24 位十六进制按 ObjectId 处理，查库换成 code；
   * - 其他字符串按 code 原样返回。
   * （设备 code 规则为 3-32 位字母数字短横线，理论上可撞 24 位 hex，实践中不会。）
   */
  async toCodes(refs: string[]): Promise<string[]> {
    const uniq = [...new Set(refs.filter(Boolean))];
    if (!uniq.length) return [];
    const oidLike = uniq.filter((r) => /^[0-9a-fA-F]{24}$/.test(r));
    if (!oidLike.length) return uniq;
    const docs = await this.model.find({ _id: { $in: oidLike } }, { code: 1 }).lean();
    const map = new Map<string, string>(docs.map((d: any) => [String(d._id), d.code]));
    return uniq.map((r) => map.get(r) ?? r);
  }

  async allCodes(): Promise<string[]> {
    const docs = await this.model.find({ status: { $ne: "disabled" } }, { code: 1 }).lean();
    return docs.map((d) => d.code);
  }
}
