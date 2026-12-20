import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import {
  AllExceptionsFilter,
  HealthController,
  HealthService,
  MetricsController,
  MetricsInterceptor,
  RabbitService,
  RedisService,
  ResponseInterceptor,
  mongoUri,
} from "@lab/common";
import { Rule, RuleSchema } from "./schemas/rule.schema";
import { Alert, AlertSchema } from "./schemas/alert.schema";
import { RulesService } from "./rules/rules.service";
import { RulesController } from "./rules/rules.controller";
import { AlertsService } from "./alerts/alerts.service";
import { AlertsController } from "./alerts/alerts.controller";
import { EvaluatorService } from "./evaluator/evaluator.service";

@Module({
  imports: [
    MongooseModule.forRoot(mongoUri()),
    MongooseModule.forFeature([
      { name: Rule.name, schema: RuleSchema },
      { name: Alert.name, schema: AlertSchema },
    ]),
  ],
  controllers: [RulesController, AlertsController, HealthController, MetricsController],
  providers: [
    RulesService,
    AlertsService,
    EvaluatorService,
    HealthService,
    RabbitService,
    RedisService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
})
export class AppModule {}
