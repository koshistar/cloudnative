<template>
  <div class="layout">
    <!-- 侧边栏 -->
    <aside class="sidebar" :class="{ collapsed }">
      <div class="logo" @click="router.push('/dashboard')">
        <span class="logo-icon">🔬</span>
        <transition name="fade">
          <span v-if="!collapsed" class="logo-text">智慧实验室</span>
        </transition>
      </div>

      <el-menu
        :default-active="activeMenu"
        :collapse="collapsed"
        :collapse-transition="false"
        class="side-menu"
        router
      >
        <el-menu-item index="/dashboard">
          <el-icon><Odometer /></el-icon>
          <template #title>监控大屏</template>
        </el-menu-item>
        <el-menu-item index="/devices">
          <el-icon><Monitor /></el-icon>
          <template #title>设备管理</template>
        </el-menu-item>
        <el-menu-item index="/alerts">
          <el-icon><Bell /></el-icon>
          <template #title>
            <span class="menu-label">告警中心</span>
            <span v-if="alertStore.openCount > 0" class="menu-badge">{{ alertStore.openCount }}</span>
          </template>
        </el-menu-item>
        <el-menu-item index="/rules">
          <el-icon><SetUp /></el-icon>
          <template #title>规则配置</template>
        </el-menu-item>
        <el-menu-item index="/reports">
          <el-icon><Document /></el-icon>
          <template #title>AI 日报</template>
        </el-menu-item>
      </el-menu>

      <div class="sidebar-foot">
        <el-tooltip :content="collapsed ? '展开菜单' : '折叠菜单'" placement="right">
          <el-button text class="collapse-btn" @click="collapsed = !collapsed">
            <el-icon><component :is="collapsed ? 'Expand' : 'Fold'" /></el-icon>
          </el-button>
        </el-tooltip>
      </div>
    </aside>

    <!-- 主区域 -->
    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <el-button text class="mobile-toggle" @click="collapsed = !collapsed">
            <el-icon><Fold /></el-icon>
          </el-button>
          <h2 class="page-name">{{ currentTitle }}</h2>
          <ChannelBadge />
        </div>

        <div class="topbar-right">
          <el-tooltip content="监控大屏" placement="bottom">
            <el-button text circle @click="router.push('/dashboard')">
              <el-icon><FullScreen /></el-icon>
            </el-button>
          </el-tooltip>

          <el-tooltip content="未确认告警" placement="bottom">
            <el-badge :value="alertStore.openCount" :hidden="alertStore.openCount === 0" :max="99">
              <el-button text circle @click="router.push('/alerts')">
                <el-icon><Bell /></el-icon>
              </el-button>
            </el-badge>
          </el-tooltip>

          <el-dropdown trigger="click" @command="handleCommand">
            <div class="user-chip">
              <div class="avatar">{{ avatarText }}</div>
              <div class="user-meta">
                <span class="username">{{ auth.username || '未登录' }}</span>
                <span class="role">{{ roleText }}</span>
              </div>
              <el-icon class="caret"><ArrowDown /></el-icon>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>
                  <span class="mono">{{ auth.user?.id ?? '-' }}</span>
                </el-dropdown-item>
                <el-dropdown-item divided command="logout">
                  <el-icon><SwitchButton /></el-icon> 退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <main class="content">
        <router-view v-slot="{ Component }">
          <transition name="fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import {
  ArrowDown,
  Bell,
  Document,
  FullScreen,
  Monitor,
  Odometer,
  SetUp,
  SwitchButton
} from '@element-plus/icons-vue'
import ChannelBadge from '@/components/ChannelBadge.vue'
import { useAlertStore } from '@/stores/alert'
import { useAuthStore } from '@/stores/auth'
import { useRealtimeStore } from '@/stores/realtime'
import { ROLE_LABEL } from '@/types'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const alertStore = useAlertStore()
const realtime = useRealtimeStore()

const collapsed = ref(false)

const activeMenu = computed(() => route.path)
const currentTitle = computed(() => (route.meta.title as string | undefined) ?? '控制台')
const roleText = computed(() => ROLE_LABEL[auth.role] ?? auth.role)
const avatarText = computed(() => {
  const name = auth.username
  return name ? name.slice(0, 1).toUpperCase() : '?'
})

onMounted(() => {
  // 管理台同样保持实时通道（用于告警角标）
  realtime.connect()
  alertStore.refreshOpenCount().catch(() => void 0)
})

async function handleCommand(cmd: string): Promise<void> {
  if (cmd !== 'logout') return
  try {
    await ElMessageBox.confirm('确定要退出登录吗？', '提示', {
      confirmButtonText: '退出',
      cancelButtonText: '取消',
      type: 'warning'
    })
  } catch {
    return
  }
  realtime.disconnect()
  auth.clear()
  await router.replace('/login')
}
</script>

<style scoped>
.layout {
  display: flex;
  min-height: 100vh;
  background: radial-gradient(1100px 500px at 15% 0%, #12233c 0%, #0b1220 60%, #080e19 100%);
}

.sidebar {
  width: 216px;
  flex: none;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--border-soft);
  background: linear-gradient(180deg, rgba(17, 28, 46, 0.96), rgba(9, 16, 28, 0.96));
  transition: width 0.22s ease;
}

.sidebar.collapsed {
  width: 64px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 58px;
  padding: 0 16px;
  cursor: pointer;
  border-bottom: 1px solid var(--border-soft);
  overflow: hidden;
  white-space: nowrap;
}

.logo-icon {
  font-size: 20px;
  flex: none;
}

.logo-text {
  font-size: 14.5px;
  font-weight: 650;
  letter-spacing: 0.04em;
  background: linear-gradient(90deg, #e6eefc, #7dd3fc);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.side-menu {
  flex: 1;
  border-right: none;
  background: transparent;
  padding: 10px 8px;
  --el-menu-bg-color: transparent;
  --el-menu-hover-bg-color: rgba(56, 189, 248, 0.08);
  --el-menu-text-color: var(--text-sub);
  --el-menu-active-color: var(--brand);
  overflow-y: auto;
  overflow-x: hidden;
}

.side-menu :deep(.el-menu-item) {
  height: 42px;
  line-height: 42px;
  margin-bottom: 4px;
  border-radius: 9px;
  font-size: 13.5px;
}

.side-menu :deep(.el-menu-item.is-active) {
  background: linear-gradient(90deg, rgba(56, 189, 248, 0.18), rgba(56, 189, 248, 0.04));
  box-shadow: inset 2px 0 0 var(--brand);
}

.menu-label {
  margin-right: 8px;
}

.menu-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: rgba(248, 113, 113, 0.9);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
}

.sidebar-foot {
  padding: 10px 8px 14px;
  border-top: 1px solid var(--border-soft);
  display: flex;
  justify-content: center;
}

.collapse-btn {
  color: var(--text-dim);
  width: 100%;
}

.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 58px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 22px;
  border-bottom: 1px solid var(--border-soft);
  background: rgba(11, 18, 32, 0.72);
  backdrop-filter: blur(10px);
  position: sticky;
  top: 0;
  z-index: 10;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.mobile-toggle {
  display: none;
}

.page-name {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.user-chip {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 4px 10px 4px 4px;
  border-radius: 999px;
  border: 1px solid var(--border-soft);
  background: rgba(10, 18, 31, 0.6);
  cursor: pointer;
  transition: border-color 0.16s ease;
}

.user-chip:hover {
  border-color: var(--border-strong);
}

.avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 12.5px;
  font-weight: 700;
  color: #04121f;
  background: linear-gradient(140deg, #7dd3fc, #38bdf8);
}

.user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.username {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-main);
}

.role {
  font-size: 10.5px;
  color: var(--text-dim);
}

.caret {
  font-size: 12px;
  color: var(--text-dim);
}

.content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.16s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@media (max-width: 860px) {
  .sidebar {
    position: fixed;
    z-index: 30;
    height: 100vh;
  }
  .sidebar.collapsed {
    transform: translateX(-100%);
    width: 216px;
  }
  .mobile-toggle {
    display: inline-flex;
  }
  .user-meta {
    display: none;
  }
}
</style>
