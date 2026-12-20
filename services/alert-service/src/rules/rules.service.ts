import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { ApiError, type CreateRuleDto, type RuleScopeDto, type RuleView, type UpdateRuleDto } from "@lab/shared";
import { Rule, RuleDocument } from "../schemas/rule.schema";

@Injectable()
export class RulesService {
  constructor(@InjectModel(Rule.name) private readonly model: Model<RuleDocument>) {}

  private toView(d: any): RuleView {
    const scope = d.scope ?? { mode: "all" };
    return {
      id: String(d._id),
      name: d.name,
      scope: {
        mode: scope.mode ?? "all",
        deviceType: scope.deviceType || undefined,
        deviceIds: scope.deviceIds?.length ? scope.deviceIds : undefined,
      } as RuleScopeDto,
      metric: d.metric,
      operator: d.operator,
      threshold: d.threshold,
      durationSec: d.durationSec ?? 0,
      level: d.level,
      enabled: d.enabled !== false,
      cooldownSec: d.cooldownSec ?? 300,
      createdAt: new Date(d.createdAt ?? Date.now()).toISOString(),
      updatedAt: new Date(d.updatedAt ?? Date.now()).toISOString(),
    };
  }

  async list(): Promise<RuleView[]> {
    const docs = await this.model.find().sort({ createdAt: -1 }).lean();
    return docs.map((d) => this.toView(d));
  }

  async enabled(): Promise<RuleView[]> {
    const docs = await this.model.find({ enabled: true }).lean();
    return docs.map((d) => this.toView(d));
  }

  async create(dto: CreateRuleDto): Promise<RuleView> {
    const doc = await this.model.create({
      name: dto.name,
      scope: dto.scope,
      metric: dto.metric,
      operator: dto.operator,
      threshold: dto.threshold,
      durationSec: dto.durationSec ?? 0,
      level: dto.level,
      cooldownSec: dto.cooldownSec ?? 300,
      enabled: dto.enabled !== false,
    });
    return this.toView(doc.toObject());
  }

  async update(id: string, dto: UpdateRuleDto): Promise<RuleView> {
    const doc = await this.model.findById(id);
    if (!doc) throw ApiError.notFound("规则不存在");
    for (const [k, v] of Object.entries(dto)) {
      if (v !== undefined && v !== null) (doc as any)[k] = v;
    }
    await doc.save();
    return this.toView(doc.toObject());
  }

  async remove(id: string): Promise<{ ok: true }> {
    const res = await this.model.deleteOne({ _id: id });
    if (!res.deletedCount) throw ApiError.notFound("规则不存在");
    return { ok: true };
  }
}
