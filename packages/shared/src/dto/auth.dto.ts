import { IsString, MinLength } from "class-validator";
import type { Role } from "../constants";

export class LoginDto {
  @IsString()
  @MinLength(3, { message: "用户名至少 3 个字符" })
  username: string;

  @IsString()
  @MinLength(6, { message: "密码至少 6 个字符" })
  password: string;
}

export interface JwtPayload {
  sub: string;
  username: string;
  role: Role;
  iat?: number;
  exp?: number;
}

export interface UserView {
  id: string;
  username: string;
  role: Role;
  displayName: string;
  disabled: boolean;
  lastLoginAt?: string;
}

export interface LoginResult {
  token: string;
  /** 访问令牌有效期（秒） */
  expiresIn: number;
  user: UserView;
}
