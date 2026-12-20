<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2>设备管理</h2>
        <div class="sub">接入、编辑与停用实验室环境监测设备</div>
      </div>
      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="搜索编号 / 名称"
          clearable
          style="width: 220px"
          :prefix-icon="Search"
          @keyup.enter="reload(1)"
          @clear="reload(1)"
        />
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px" @change="reload(1)">
          <el-option label="在线" value="online" />
          <el-option label="离线" value="offline" />
          <el-option label="已停用" value="disabled" />
        </el-select>
        <el-button :icon="Refresh" @click="reload()">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建设备</el-button>
      </div>
    </div>

    <div class="panel table-panel">
      <el-table v-loading="loading" :data="rows" stripe style="width: 100%">
        <el-table-column prop="code" label="编号" width="150">
          <template #default="{ row }">
            <span class="mono code-cell">{{ row.code }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="名称" min-width="140" show-overflow-tooltip />
        <el-table-column label="位置" min-width="160">
          <template #default="{ row }">{{ locationText(row) }}</template>
        </el-table-column>
        <el-table-column label="类型" width="110">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" type="info">{{ DEVICE_TYPE_LABEL[row.type as DeviceType] }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <span class="status-cell">
              <i class="dot" :class="row.status"></i>
              {{ DEVICE_STATUS_LABEL[row.status as DeviceStatus] }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="最后上报" width="170">
          <template #default="{ row }">
            <span class="text-dim">{{ row.lastSeenAt ? formatDateTime(row.lastSeenAt) : '从未上报' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="标签" min-width="140">
          <template #default="{ row }">
            <template v-if="row.tags?.length">
              <el-tag v-for="t in row.tags.slice(0, 2)" :key="t" size="small" class="tag-item" effect="plain">
                {{ t }}
              </el-tag>
              <span v-if="row.tags.length > 2" class="text-dim"> +{{ row.tags.length - 2 }}</span>
            </template>
            <span v-else class="text-dim">—</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button link type="warning" size="small" @click="handleRotate(row)">轮换密钥</el-button>
            <el-button
              link
              :type="row.status === 'disabled' ? 'success' : 'danger'"
              size="small"
              @click="handleToggle(row)"
            >
              {{ row.status === 'disabled' ? '启用' : '停用' }}
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="暂无设备，点击右上角「新建设备」接入" :image-size="80" />
        </template>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :total="total"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          background
          @current-change="reload()"
          @size-change="reload(1)"
        />
      </div>
    </div>

    <!-- 新建 / 编辑弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="editing ? '编辑设备' : '新建设备'"
      width="520px"
      :close-on-click-modal="false"
      @closed="resetForm"
    >
      <el-form ref="formRef" :model="form" :rules="formRules" label-width="86px">
        <el-form-item label="设备编号" prop="code">
          <el-input
            v-model="form.code"
            placeholder="3-32 位字母、数字或短横线，如 LAB-TH-001"
            :disabled="editing"
            maxlength="32"
          />
        </el-form-item>
        <el-form-item label="设备名称" prop="name">
          <el-input v-model="form.name" placeholder="如 一号实验室温湿度" maxlength="40" />
        </el-form-item>
        <el-form-item label="设备类型" prop="type">
          <el-select v-model="form.type" placeholder="请选择" style="width: 100%">
            <el-option label="温湿度" value="temp_humidity" />
            <el-option label="空气质量" value="air_quality" />
            <el-option label="综合监测" value="combo" />
          </el-select>
        </el-form-item>
        <el-form-item label="位置" required>
          <div class="location-row">
            <el-form-item prop="location.building" class="nested">
              <el-input v-model="form.location.building" placeholder="楼栋，如 A 栋" />
            </el-form-item>
            <el-form-item prop="location.floor" class="nested">
              <el-input-number v-model="form.location.floor" :min="1" :max="99" controls-position="right" placeholder="楼层" />
            </el-form-item>
            <el-form-item prop="location.room" class="nested">
              <el-input v-model="form.location.room" placeholder="房间，如 305" />
            </el-form-item>
          </div>
        </el-form-item>
        <el-form-item label="标签">
          <el-select
            v-model="form.tags"
            multiple
            filterable
            allow-create
            default-first-option
            placeholder="回车创建标签"
            style="width: 100%"
          >
            <el-option v-for="t in tagSuggestions" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">
          {{ editing ? '保存' : '创建' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- apiKey 一次性展示弹窗 -->
    <el-dialog
      v-model="keyDialogVisible"
      title="设备密钥（仅此一次展示）"
      width="540px"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
      :show-close="false"
    >
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="请立即复制并妥善保存"
        description="该 API Key 只在此处展示一次，关闭后无法再次查看，只能轮换重新生成。"
      />
      <div class="key-box">
        <code class="key-text">{{ generatedKey }}</code>
        <el-button size="small" type="primary" plain :icon="CopyDocument" @click="copyKey">复制</el-button>
      </div>
      <div class="key-meta">
        设备：<span class="mono">{{ keyDeviceCode }}</span>
      </div>
      <template #footer>
        <el-checkbox v-model="copiedConfirmed" class="confirm-check">我已复制并妥善保存</el-checkbox>
        <el-button type="primary" :disabled="!copiedConfirmed" @click="closeKeyDialog">完成</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { CopyDocument, Plus, Refresh, Search } from '@element-plus/icons-vue'
import { deviceApi } from '@/api'
import {
  DEVICE_STATUS_LABEL,
  DEVICE_TYPE_LABEL,
  type CreateDeviceDto,
  type DeviceStatus,
  type DeviceType,
  type DeviceView
} from '@/types'
import { formatDateTime } from '@/utils/format'

const loading = ref(false)
const submitting = ref(false)
const rows = ref<DeviceView[]>([])
const total = ref(0)

const query = reactive({
  page: 1,
  pageSize: 20,
  status: '' as DeviceStatus | '',
  keyword: ''
})

const tagSuggestions = ['一号实验室', '二号实验室', '洁净区', '走廊', '试剂柜']

/* ===== 表单 ===== */
const dialogVisible = ref(false)
const editing = ref(false)
const editingCode = ref('')
const formRef = ref<FormInstance>()

interface DeviceForm {
  code: string
  name: string
  type: DeviceType
  location: { building: string; floor?: number; room: string }
  tags: string[]
}

const form = reactive<DeviceForm>({
  code: '',
  name: '',
  type: 'combo',
  location: { building: '', floor: undefined, room: '' },
  tags: []
})

/** 编号：3-32 位字母数字短横线 */
const CODE_PATTERN = /^[A-Za-z0-9-]{3,32}$/

const formRules: FormRules = {
  code: [
    { required: true, message: '请输入设备编号', trigger: 'blur' },
    {
      validator: (_rule, value: string, callback) => {
        if (!value) return callback()
        if (!CODE_PATTERN.test(value)) {
          return callback(new Error('须为 3-32 位字母、数字或短横线'))
        }
        callback()
      },
      trigger: 'blur'
    }
  ],
  name: [
    { required: true, message: '请输入设备名称', trigger: 'blur' },
    { min: 2, max: 40, message: '名称长度 2-40 位', trigger: 'blur' }
  ],
  type: [{ required: true, message: '请选择设备类型', trigger: 'change' }],
  'location.building': [{ required: true, message: '请输入楼栋', trigger: 'blur' }],
  'location.room': [{ required: true, message: '请输入房间号', trigger: 'blur' }]
}

/* ===== 密钥弹窗 ===== */
const keyDialogVisible = ref(false)
const generatedKey = ref('')
const keyDeviceCode = ref('')
const copiedConfirmed = ref(false)

function locationText(row: DeviceView): string {
  const { building, floor, room } = row.location ?? { building: '', room: '' }
  return [building, floor ? `${floor}F` : '', room].filter(Boolean).join(' · ')
}

async function reload(page?: number): Promise<void> {
  if (typeof page === 'number') query.page = page
  loading.value = true
  try {
    const res = await deviceApi.listDevices({
      page: query.page,
      pageSize: query.pageSize,
      status: query.status,
      keyword: query.keyword.trim()
    })
    rows.value = res.items
    total.value = res.total
  } catch {
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editing.value = false
  editingCode.value = ''
  dialogVisible.value = true
}

function openEdit(row: DeviceView): void {
  editing.value = true
  editingCode.value = row.code
  form.code = row.code
  form.name = row.name
  form.type = row.type
  form.location = {
    building: row.location?.building ?? '',
    floor: row.location?.floor,
    room: row.location?.room ?? ''
  }
  form.tags = [...(row.tags ?? [])]
  dialogVisible.value = true
}

function resetForm(): void {
  formRef.value?.clearValidate()
  form.code = ''
  form.name = ''
  form.type = 'combo'
  form.location = { building: '', floor: undefined, room: '' }
  form.tags = []
}

async function handleSubmit(): Promise<void> {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    if (editing.value) {
      await deviceApi.updateDevice(editingCode.value, {
        name: form.name.trim(),
        location: {
          building: form.location.building.trim(),
          floor: form.location.floor,
          room: form.location.room.trim()
        },
        tags: form.tags
      })
      ElMessage.success('设备已更新')
      dialogVisible.value = false
      await reload()
    } else {
      const payload: CreateDeviceDto = {
        code: form.code.trim(),
        name: form.name.trim(),
        type: form.type,
        location: {
          building: form.location.building.trim(),
          floor: form.location.floor,
          room: form.location.room.trim()
        },
        tags: form.tags
      }
      const res = await deviceApi.createDevice(payload)
      dialogVisible.value = false
      showKey(res.apiKey, res.device.code)
      await reload(1)
    }
  } catch {
    // 错误提示由拦截器统一处理
  } finally {
    submitting.value = false
  }
}

function showKey(key: string, code: string): void {
  generatedKey.value = key
  keyDeviceCode.value = code
  copiedConfirmed.value = false
  keyDialogVisible.value = true
}

async function copyKey(): Promise<void> {
  try {
    await navigator.clipboard.writeText(generatedKey.value)
    ElMessage.success('密钥已复制到剪贴板')
    copiedConfirmed.value = true
  } catch {
    ElMessage.warning('浏览器拒绝访问剪贴板，请手动选中复制')
  }
}

function closeKeyDialog(): void {
  keyDialogVisible.value = false
  generatedKey.value = ''
  keyDeviceCode.value = ''
  copiedConfirmed.value = false
}

async function handleRotate(row: DeviceView): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定要为设备「${row.name}」轮换密钥吗？旧密钥将立即失效。`,
      '轮换设备密钥',
      { confirmButtonText: '确认轮换', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  try {
    const res = await deviceApi.rotateDeviceKey(row.code)
    showKey(res.apiKey, row.code)
  } catch {
    // 统一提示
  }
}

async function handleToggle(row: DeviceView): Promise<void> {
  const willDisable = row.status !== 'disabled'
  try {
    await ElMessageBox.confirm(
      willDisable
        ? `确定停用设备「${row.name}」吗？停用后不再接收上报与产生告警。`
        : `确定启用设备「${row.name}」吗？`,
      willDisable ? '停用设备' : '启用设备',
      { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  try {
    await deviceApi.updateDevice(row.code, { disabled: willDisable })
    ElMessage.success(willDisable ? '设备已停用' : '设备已启用')
    await reload()
  } catch {
    // 统一提示
  }
}

onMounted(() => void reload())
</script>

<style scoped>
.table-panel {
  padding: 6px 14px 14px;
}

.code-cell {
  font-size: 12.5px;
  color: #7dd3fc;
  letter-spacing: 0.03em;
}

.status-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
}

.dot.online {
  background: var(--success);
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.15);
}

.dot.offline {
  background: var(--danger);
  box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.14);
}

.dot.disabled {
  background: var(--text-dim);
}

.tag-item {
  margin-right: 4px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  padding: 12px 4px 0;
}

.location-row {
  display: grid;
  grid-template-columns: 1.4fr 0.9fr 1fr;
  gap: 8px;
  width: 100%;
}

.nested {
  margin-bottom: 0 !important;
}

.key-box {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(4, 12, 22, 0.8);
  border: 1px dashed rgba(56, 189, 248, 0.4);
}

.key-text {
  flex: 1;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 12.5px;
  color: #7dd3fc;
  word-break: break-all;
  line-height: 1.6;
}

.key-meta {
  margin-top: 10px;
  font-size: 12px;
  color: var(--text-dim);
}

.confirm-check {
  margin-right: 16px;
}

:deep(.el-form-item__label) {
  color: var(--text-sub);
  font-size: 12.5px;
}
</style>
