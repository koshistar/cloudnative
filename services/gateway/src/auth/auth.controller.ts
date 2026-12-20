import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req } from "@nestjs/common";
import { AuthService } from "./auth.service";
// LoginDto 必须值导入，否则 design:paramtypes 退化为 Function，ValidationPipe 失效
import { ApiError, ROLES, LoginDto, type Role } from "@lab/shared";

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("auth/login")
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Get("auth/me")
  me(@Req() req: any) {
    return this.auth.me(req.user.sub);
  }

  @Get("users")
  list(@Req() req: any) {
    if (req.user?.role !== "admin") throw ApiError.forbidden("仅管理员可查看用户列表");
    return this.auth.list();
  }

  @Post("users")
  create(@Req() req: any, @Body() body: { username: string; password: string; role: Role; displayName?: string }) {
    if (req.user?.role !== "admin") throw ApiError.forbidden("仅管理员可创建用户");
    if (!ROLES.includes(body.role)) throw ApiError.badRequest("非法角色");
    return this.auth.createUser(body);
  }

  @Patch("users/:id")
  patch(@Req() req: any, @Param("id") id: string, @Body() body: { disabled?: boolean }) {
    if (req.user?.role !== "admin") throw ApiError.forbidden("仅管理员可修改用户");
    return this.auth.setDisabled(id, Boolean(body.disabled));
  }
}
