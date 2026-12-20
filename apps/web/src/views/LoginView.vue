<template>
  <div class="login-page">
    <!-- 背景装饰 -->
    <div class="bg-grid"></div>
    <div class="bg-glow glow-a"></div>
    <div class="bg-glow glow-b"></div>

    <div class="login-card">
      <div class="brand">
        <div class="brand-logo">🔬</div>
        <div class="brand-text">
          <h1>智慧实验室环境监测平台</h1>
          <p>Laboratory Environment Monitoring</p>
        </div>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        size="large"
        @keyup.enter="handleSubmit"
      >
        <el-form-item label="用户名" prop="username">
          <el-input v-model="form.username" placeholder="请输入用户名" :prefix-icon="User" clearable />
        </el-form-item>

        <el-form-item label="密码" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="请输入密码"
            :prefix-icon="Lock"
            show-password
            clearable
          />
        </el-form-item>

        <el-button type="primary" class="submit-btn" :loading="loading" @click="handleSubmit">
          {{ loading ? '登录中…' : '登 录' }}
        </el-button>
      </el-form>

      <div class="tip">
        <el-icon><InfoFilled /></el-icon>
        <span>请使用实验室管理员分配的账号登录。</span>
      </div>
    </div>

    <div class="footer">智慧实验室 · 环境监测与告警联动</div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { InfoFilled, Lock, User } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

const formRef = ref<FormInstance>()
const loading = ref(false)

const form = reactive({ username: '', password: '' })

const rules: FormRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码至少 6 位', trigger: 'blur' }
  ]
}

async function handleSubmit(): Promise<void> {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  loading.value = true
  try {
    await auth.login(form.username.trim(), form.password)
    ElMessage.success('登录成功')
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard'
    await router.replace(redirect)
  } catch {
    // 错误提示已由 axios 拦截器统一处理
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page {
  position: relative;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(1200px 600px at 20% 0%, #12233c 0%, #0b1220 55%, #070d18 100%);
  overflow: hidden;
  padding: 24px;
}

.bg-grid {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(rgba(120, 160, 220, 0.06) 1px, transparent 1px),
    linear-gradient(90deg, rgba(120, 160, 220, 0.06) 1px, transparent 1px);
  background-size: 42px 42px;
  mask-image: radial-gradient(circle at 50% 40%, #000 0%, transparent 78%);
}

.bg-glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(90px);
  opacity: 0.4;
}

.glow-a {
  width: 420px;
  height: 420px;
  background: #0ea5e9;
  top: -140px;
  left: -100px;
}

.glow-b {
  width: 380px;
  height: 380px;
  background: #7c3aed;
  bottom: -160px;
  right: -80px;
  opacity: 0.28;
}

.login-card {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 420px;
  padding: 32px 30px 24px;
  border-radius: 20px;
  border: 1px solid rgba(120, 160, 220, 0.22);
  background: linear-gradient(165deg, rgba(23, 37, 60, 0.92), rgba(11, 19, 33, 0.94));
  box-shadow: 0 24px 70px rgba(2, 8, 20, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(10px);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 26px;
}

.brand-logo {
  width: 46px;
  height: 46px;
  display: grid;
  place-items: center;
  font-size: 24px;
  border-radius: 13px;
  background: linear-gradient(145deg, rgba(56, 189, 248, 0.22), rgba(124, 58, 237, 0.22));
  border: 1px solid rgba(56, 189, 248, 0.35);
  box-shadow: 0 0 22px rgba(56, 189, 248, 0.24);
}

.brand-text h1 {
  font-size: 17.5px;
  font-weight: 650;
  letter-spacing: 0.02em;
}

.brand-text p {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--text-dim);
  letter-spacing: 0.02em;
}

.submit-btn {
  width: 100%;
  height: 44px;
  margin-top: 8px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.3em;
  border-radius: 10px;
  background: linear-gradient(120deg, #0ea5e9, #2563eb);
  border: none;
  box-shadow: 0 10px 26px rgba(14, 165, 233, 0.32);
}

.tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 20px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(56, 189, 248, 0.07);
  border: 1px solid rgba(56, 189, 248, 0.16);
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-sub);
}

.footer {
  position: absolute;
  bottom: 18px;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 11.5px;
  color: var(--text-dim);
  letter-spacing: 0.04em;
}

:deep(.el-form-item__label) {
  font-size: 12.5px;
  color: var(--text-sub);
  padding-bottom: 6px;
}
</style>
