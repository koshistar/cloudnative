import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type AxiosInstance,
  type InternalAxiosRequestConfig
} from 'axios'
import { ElMessage } from 'element-plus'
import type { ApiEnvelope, AuthUser } from '@/types'

/** localStorage 键名 */
export const TOKEN_KEY = 'lab_web_token'
export const USER_KEY = 'lab_web_user'

/** 业务异常：后端 code !== 0 或 HTTP 非 2xx 时抛出 */
export class ApiError extends Error {
  code: number
  traceId?: string
  status?: number

  constructor(message: string, code: number, traceId?: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.traceId = traceId
    this.status = status
  }
}

/** 读取本地 token */
export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? ''
}

/** 写入本地 token */
export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

/** 读取本地缓存用户 */
export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as AuthUser
  } catch {
    return null
  }
}

/** 写入本地缓存用户 */
export function setStoredUser(user: AuthUser | null): void {
  if (!user) {
    localStorage.removeItem(USER_KEY)
    return
  }
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

/** 清除本地登录态 */
export function clearAuthStorage(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

/** 401 处理器（由 router 注册，避免循环依赖） */
let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(fn: () => void): void {
  unauthorizedHandler = fn
}

/** 错误提示（同一文案合并，避免轮询刷屏） */
function toastError(message: string): void {
  ElMessage({ type: 'error', message, grouping: true, duration: 3500 })
}

/** 扩展 axios 配置：silent 为 true 时不弹出全局错误提示 */
declare module 'axios' {
  export interface AxiosRequestConfig {
    /** 静默模式：不自动弹出错误提示（轮询等场景使用） */
    silent?: boolean
  }
}

const service: AxiosInstance = axios.create({
  baseURL: '/api/v1',
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' }
})

/** 请求拦截：注入 Authorization */
service.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

/** 响应拦截：拆包 data，统一错误处理 */
service.interceptors.response.use(
  (response) => {
    const body = response.data as ApiEnvelope<unknown> | undefined
    // 后端统一响应包：code !== 0 视为业务失败
    if (body && typeof body === 'object' && typeof body.code === 'number') {
      if (body.code !== 0) {
        const err = new ApiError(body.message || '请求失败', body.code, body.traceId, response.status)
        if (!response.config.silent) toastError(err.message)
        return Promise.reject(err)
      }
      return body.data as never
    }
    // 非标准响应（如文件流）直接返回原始 data
    return response.data as never
  },
  (error: AxiosError<ApiEnvelope<unknown>>) => {
    const status = error.response?.status
    const envelope = error.response?.data
    const silent = error.config?.silent === true

    // 401：清除登录态并跳转登录页
    if (status === 401 && error.config?.url !== '/auth/login') {
      clearAuthStorage()
      if (!silent) toastError('登录已失效，请重新登录')
      unauthorizedHandler?.()
      return Promise.reject(new ApiError('登录已失效，请重新登录', 40101, envelope?.traceId, 401))
    }

    let message = envelope?.message
    if (!message) {
      if (error.code === 'ECONNABORTED') {
        message = '请求超时，请稍后重试'
      } else if (!error.response) {
        message = '网络异常，无法连接服务器'
      } else if (status === 403) {
        message = '没有权限执行该操作'
      } else if (status === 404) {
        message = '请求的资源不存在'
      } else if (status && status >= 500) {
        message = '服务器开小差了，请稍后重试'
      } else {
        message = error.message || '请求失败'
      }
    }

    if (!silent) toastError(message)
    return Promise.reject(
      new ApiError(message, envelope?.code ?? status ?? 50000, envelope?.traceId, status)
    )
  }
)

/** 类型化的 HTTP 客户端（拦截器已拆出 data 字段） */
export const http = {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return service.get(url, config) as unknown as Promise<T>
  },
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return service.post(url, data, config) as unknown as Promise<T>
  },
  patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return service.patch(url, data, config) as unknown as Promise<T>
  },
  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return service.put(url, data, config) as unknown as Promise<T>
  },
  delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return service.delete(url, config) as unknown as Promise<T>
  }
}

export default http
