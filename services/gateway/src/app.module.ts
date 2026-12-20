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
import { User, UserSchema } from "./auth/user.schema";
import { AuthService } from "./auth/auth.service";
import { AuthController } from "./auth/auth.controller";
import { WsHub } from "./ws/ws.hub";
import { EventConsumer } from "./events/event.consumer";

@Module({
  imports: [
    MongooseModule.forRoot(mongoUri()),
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
  ],
  controllers: [AuthController, HealthController, MetricsController],
  providers: [
    AuthService,
    WsHub,
    EventConsumer,
    HealthService,
    RabbitService,
    RedisService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
  exports: [AuthService, WsHub],
})
export class AppModule {}
