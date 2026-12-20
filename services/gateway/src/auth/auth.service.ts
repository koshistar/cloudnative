import { env } from "@lab/common";
import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { ApiError, LoginDto, type LoginResult, type Role, type UserView } from "@lab/shared";
import { User, UserDocument } from "./user.schema";
import { hashPassword, verifyPassword } from "./password";
import { signToken, verifyToken, type JwtPayload } from "./jwt";

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(@InjectModel(User.name) private readonly model: Model<UserDocument>) {}

  /** 首次启动按环境变量注入管理员账号，幂等 */
  async onModuleInit() {
    const username = env.str("ADMIN_USERNAME");
    const password = env.str("ADMIN_PASSWORD");
    const existing = await this.model.findOne({ username }).lean();
    if (!existing) {
      await this.model.create({
        username,
        passwordHash: await hashPassword(password),
        role: "admin",
        displayName: "系统管理员",
      });
      this.logger.log("管理员账号已初始化");
    }
  }

  static toView(d: any): UserView {
    return {
      id: String(d._id),
      username: d.username,
      role: d.role,
      displayName: d.displayName ?? "",
      disabled: Boolean(d.disabled),
      lastLoginAt: d.lastLoginAt ? new Date(d.lastLoginAt).toISOString() : undefined,
    };
  }

  async login(dto: LoginDto): Promise<LoginResult> {
    const user = await this.model.findOne({ username: dto.username });
    if (!user || !(await verifyPassword(dto.password, user.passwordHash))) {
      this.logger.warn("登录失败");
      throw ApiError.unauthorized("用户名或密码错误");
    }
    if (user.disabled) throw ApiError.forbidden("账号已停用");
    user.lastLoginAt = new Date();
    await user.save();
    const token = signToken({ sub: String(user._id), username: user.username, role: user.role as Role });
    return { token, user: AuthService.toView(user.toObject()), expiresIn: 8 * 3600 };
  }

  async me(userId: string): Promise<UserView> {
    const user = await this.model.findById(userId).lean();
    if (!user) throw ApiError.unauthorized("账号不存在");
    return AuthService.toView(user);
  }

  async list(): Promise<UserView[]> {
    const docs = await this.model.find().sort({ createdAt: 1 }).lean();
    return docs.map(AuthService.toView);
  }

  async createUser(dto: { username: string; password: string; role: Role; displayName?: string }): Promise<UserView> {
    const exists = await this.model.findOne({ username: dto.username }).lean();
    if (exists) throw ApiError.conflict("用户名已存在");
    const doc = await this.model.create({
      username: dto.username,
      passwordHash: await hashPassword(dto.password),
      role: dto.role,
      displayName: dto.displayName ?? "",
    });
    return AuthService.toView(doc.toObject());
  }

  async setDisabled(id: string, disabled: boolean): Promise<UserView> {
    const doc = await this.model.findById(id);
    if (!doc) throw ApiError.notFound("用户不存在");
    doc.disabled = disabled;
    await doc.save();
    return AuthService.toView(doc.toObject());
  }

  authenticate(token?: string): JwtPayload | null {
    if (!token) return null;
    return verifyToken(token.replace(/^Bearer\s+/i, ""));
  }
}
