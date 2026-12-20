import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { RulesService } from "./rules.service";
// DTO 必须值导入：type-only 会让装饰器元数据退化为 Function，校验被静默跳过
import { CreateRuleDto, UpdateRuleDto, type RuleView } from "@lab/shared";

@Controller("rules")
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get()
  list(): Promise<RuleView[]> {
    return this.rules.list();
  }

  @Post()
  create(@Body() dto: CreateRuleDto): Promise<RuleView> {
    return this.rules.create(dto);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() dto: UpdateRuleDto): Promise<RuleView> {
    return this.rules.update(id, dto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.rules.remove(id);
  }
}
