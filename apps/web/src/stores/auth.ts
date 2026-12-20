import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { authApi } from '@/api'
import {
  clearAuthStorage,
  getStoredUser,
  getToken,
  setStoredUser,
  setToken
} from '@/api/http'
import type { AuthUser } from '@/types'

/**
 * 认证状态：token / user / 登录 / 登出
 */
export const useAuthStore = defineStore('auth', () => {
  const token = ref<string>(getToken())
  const user = ref<AuthUser | null>(getStoredUser())

  const isLoggedIn = computed(() => Boolean(token.value))
  const role = computed(() => user.value?.role ?? 'viewer')
  const username = computed(() => user.value?.username ?? '')

  /** 登录：写入 token 与用户信息 */
  async function login(usernameInput: string, password: string): Promise<void> {
    const result = await authApi.login({ username: usernameInput, password })
    token.value = result.token
    user.value = result.user
    setToken(result.token)
    setStoredUser(result.user)
  }

  /** 拉取当前用户（刷新页面后校验 token 有效性） */
  async function fetchMe(): Promise<void> {
    if (!token.value) return
    const me = await authApi.fetchMe()
    user.value = me
    setStoredUser(me)
  }

  /** 清除登录态 */
  function clear(): void {
    token.value = ''
    user.value = null
    clearAuthStorage()
  }

  return { token, user, isLoggedIn, role, username, login, fetchMe, clear }
})
