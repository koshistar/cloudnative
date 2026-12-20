import http from './http'
import type { AuthUser, LoginResult } from '@/types'

/** 登录 */
export function login(payload: { username: string; password: string }): Promise<LoginResult> {
  return http.post<LoginResult>('/auth/login', payload)
}

/** 获取当前登录用户信息 */
export function fetchMe(): Promise<AuthUser> {
  return http.get<AuthUser>('/auth/me')
}
