<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2>规则配置</h2>
        <div class="sub">配置阈值触发规则，条件持续满足后自动生成告警</div>
      </div>
      <div class="toolbar">
        <el-button :icon="Refresh" @click="load">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建规则</el-button>
      </div>
    </div>

    <div class="panel table-panel">
      <el-table v-loading="loading" :data="rules" style="width: 100%">
        <el-table-column label="规则名称" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="rule-name">
              <span>{{ row.name }}</span>
              <el-tag v-if="!row.enabled" size="small" type="info" effect="plain">已停用</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="作用范围" min-width="150">
          <template #default="{ row }">{{ scopeText(row.scope) }}</template>
        </el-table-column>
        <el-table-column label="条件" min-width="190">
          <template #default="{ row }">
            <span class="cond">
              <span class="cond-metric" :style="{ color: METRIC_META[row.metric as MetricKey]?.color }">
                {{ METRIC_META[row.metric as MetricKey]?.label ?? row.metric }}
              </span>
              <span class="mono cond-op">{{ operatorSymbol(row.operator) }}</span>
              <span class="mono cond-val">{{ row.threshold }}</span>
              <span class="unit">{{ METRIC_META[row.metric as MetricKey]?.unit }}</span>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="持续 / 冷却" width="130" align="center">
          <template #default="{ row }">
            <span class="mono text-sub">{{ row.durationSec }}s / {{ row.cooldownSec }}s</span>
          </template>
        </el-table-column>
        <el-table-column label="级别" width="96">
          <template #default="{ row }">
            <el-tag :type="levelTagType(row.level)" size="small" effect="dark" round>
              {{ ALERT_LEVEL_LABEL[row.level as AlertLevel] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="启用" width="80" align="center">
          <template #default="{ row }">
            <el-switch
              :model-value="row.enabled"
              size="small"
              :loading="togglingId === row.id"
              @change="(val: string | number | boolean) => handleToggle(row, Boolean(val))"
            />
          </template>
        </el-table-column>
        <el-table-column label="更新时间" width="170">
          <template #default="{ row }">
            <span class="text-dim">{{ formatDateTime(row.updatedAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="暂无规则，点击「新建规则」开始配置" :image-size="80" />
        </template>
      </el-table>
    </div>

    <!-- 新建 / 编辑规则 -->
    <el-dialog
      v-model="dialogVisible"
      :title="editing ? '编辑规则' : '新建规则'"
      width="580px"
      :close-on-click-modal="false"
      @closed="resetForm"
    >
      <el-form ref="formRef" :model="form" :rules="formRules" label-width="96px">
        <el-form-item label="规则名称" prop="name">
          <el-input v-model="form.name" placeholder="如 CO₂ 浓度过高" maxlength="40" />
        </el-form-item>

        <el-form-item label="作用范围" prop="scope.mode">
          <el-radio-group v-model="form.scope.mode" @change="onScopeModeChange">
            <el-radio-button value="all">全部设备</el-radio-button>
            <el-radio-button value="type">按类型</el-radio-button>
            <el-radio-button value="ids">指定设备</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item v-if="form.scope.mode === 'type'" label="设备类型" prop="scope.deviceType">
          <el-select v-model="form.scope.deviceType" placeholder="请选择设备类型" style="width: 100%">
            <el-option label="温湿度" value="temp_humidity" />
            <el-option label="空气质量" value="air_quality" />
            <el-option label="综合监测" value="combo" />
          </el-select>
        </el-form-item>

        <el-form-item v-if="form.scope.mode === 'ids'" label="目标设备" prop="scope.deviceIds">
          <el-select
            v-model="form.scope.deviceIds"
            multiple
            filterable
            placeholder="选择设备（可多选）"
            style="width: 100%"
          >
            <el-option v-for="d in devices" :key="d.id" :label="`${d.name}（${d.code}）`" :value="d.code" />
          </el-select>
        </el-form-item>

        <el-form-item label="监测指标" prop="metric">
          <el-select v-model="form.metric" style="width: 100%" @change="onMetricChange">
            <el-option
              v-for="m in metricOptions"
              :key="m.key"
              :label="`${m.label}（${m.unit}）`"
              :value="m.key"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="触发条件" prop="threshold">
          <div class="threshold-row">
            <el-select v-model="form.operator" style="width: 150px">
              <el-option label="大于 >" value="gt" />
              <el-option label="大于等于 ≥" value="gte" />
              <el-option label="小于 <" value="lt" />
              <el-option label="小于等于 ≤" value="lte" />
            </el-select>
            <el-input-number
              v-model="form.threshold"
              :min="thresholdMin"
              :max="thresholdMax"
              :step="thresholdStep"
              :precision="thresholdPrecision"
              controls-position="right"
              style="flex: 1"
            />
            <!-- 单位跟随指标变化 -->
            <span class="unit-badge">{{ currentMetric.unit }}</span>
          </div>
        </el-form-item>

        <el-form-item label="持续时间" prop="durationSec">
          <div class="suffix-row">
            <el-input-number v-model="form.durationSec" :min="0" :max="86400" :step="30" controls-position="right" />
            <span class="suffix">秒（条件需连续满足该时长才触发）</span>
          </div>
        </el-form-item>

        <el-form-item label="告警级别" prop="level">
          <el-radio-group v-model="form.level">
            <el-radio-button value="info">提示</el-radio-button>
            <el-radio-button value="warn">警告</el-radio-button>
            <el-radio-button value="critical">严重</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="冷却时间" prop="cooldownSec">
          <div class="suffix-row">
            <el-input-number v-model="form.cooldownSec" :min="0" :max="86400" :step="60" controls-position="right" />
            <span class="suffix">秒（同一规则重复触发的最小间隔）</span>
          </div>
        </el-form-item>

        <el-form-item label="启用规则">
          <el-switch v-model="form.enabled" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">
          {{ editing ? '保存' : '创建' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { Plus, Refresh } from '@element-plus/icons-vue'
import { deviceApi, ruleApi } from '@/api'
import {
  ALERT_LEVEL_LABEL,
  DEVICE_TYPE_LABEL,
  METRIC_META,
  METRIC_KEYS,
  type AlertLevel,
  type CreateRuleDto,
  type DeviceType,
  type DeviceView,
  type MetricKey,
  type RuleOperator,
  type RuleScope,
  type RuleView
} from '@/types'
import { formatDateTime } from '@/utils/format'

const loading = ref(false)
const submitting = ref(false)
const togglingId = ref('')
const rules = ref<RuleView[]>([])
const devices = ref<DeviceView[]>([])

const metricOptions = METRIC_KEYS.map((k) => METRIC_META[k])

/* ===== 表单 ===== */
const dialogVisible = ref(false)
const editing = ref(false)
const editingId = ref('')
const formRef = ref<FormInstance>()

interface RuleForm {
  name: string
  scope: { mode: RuleScope['mode']; deviceType?: string; deviceIds?: string[] }
  metric: MetricKey
  operator: RuleOperator
  threshold: number
  durationSec: number
  level: AlertLevel
  enabled: boolean
  cooldownSec: number
}

/** 各指标默认阈值（切换指标时联动） */
const DEFAULT_THRESHOLD: Record<MetricKey, number> = {
  temp: 30,
  humidity: 60,
  co2: 1000,
  pm25: 75
}

const form = reactive<RuleForm>({
  name: '',
  scope: { mode: 'all' },
  metric: 'co2',
  operator: 'gt',
  threshold: DEFAULT_THRESHOLD.co2,
  durationSec: 300,
  level: 'warn',
  enabled: true,
  cooldownSec: 600
})

const currentMetric = computed(() => METRIC_META[form.metric])

/** 阈值范围跟随指标 */
const thresholdMin = computed(() => currentMetric.value.min)
const thresholdMax = computed(() => currentMetric.value.max)
const thresholdPrecision = computed(() => currentMetric.value.precision)
const thresholdStep = computed(() => (form.metric === 'co2' ? 50 : form.metric === 'pm25' ? 5 : 1))

const formRules: FormRules = {
  name: [
    { required: true, message: '请输入规则名称', trigger: 'blur' },
    { min: 2, max: 40, message: '名称长度 2-40 位', trigger: 'blur' }
  ],
  metric: [{ required: true, message: '请选择监测指标', trigger: 'change' }],
  threshold: [{ required: true, message: '请输入阈值', trigger: 'blur' }],
  'scope.deviceType': [
    {
      validator: (_r, value, cb) => {
        if (form.scope.mode === 'type' && !value) return cb(new Error('请选择设备类型'))
        cb()
      },
      trigger: 'change'
    }
  ],
  'scope.deviceIds': [
    {
      validator: (_r, value: string[] | undefined, cb) => {
        if (form.scope.mode === 'ids' && (!value || value.length === 0)) {
          return cb(new Error('请至少选择一台设备'))
        }
        cb()
      },
      trigger: 'change'
    }
  ]
}

function scopeText(scope: RuleScope): string {
  if (!scope) return '—'
  if (scope.mode === 'all') return '全部设备'
  if (scope.mode === 'type') {
    return `类型：${DEVICE_TYPE_LABEL[scope.deviceType as DeviceType] ?? scope.deviceType}`
  }
  return `指定 ${scope.deviceIds?.length ?? 0} 台设备`
}

function operatorSymbol(op: string): string {
  const map: Record<string, string> = { gt: '>', gte: '≥', lt: '<', lte: '≤' }
  return map[op] ?? op
}

function levelTagType(level: AlertLevel): 'info' | 'warning' | 'danger' {
  if (level === 'critical') return 'danger'
  if (level === 'warn') return 'warning'
  return 'info'
}

/** 指标变化时同步阈值与单位 */
function onMetricChange(): void {
  form.threshold = DEFAULT_THRESHOLD[form.metric]
}

function onScopeModeChange(): void {
  if (form.scope.mode !== 'type') form.scope.deviceType = undefined
  if (form.scope.mode !== 'ids') form.scope.deviceIds = undefined
  formRef.value?.clearValidate(['scope.deviceType', 'scope.deviceIds'])
}

async function load(): Promise<void> {
  loading.value = true
  try {
    rules.value = await ruleApi.listRules()
  } catch {
    rules.value = []
  } finally {
    loading.value = false
  }
}

async function loadDevices(): Promise<void> {
  try {
    devices.value = await deviceApi.listDeviceOptions()
  } catch {
    devices.value = []
  }
}

function openCreate(): void {
  editing.value = false
  editingId.value = ''
  dialogVisible.value = true
}

function openEdit(row: RuleView): void {
  editing.value = true
  editingId.value = row.id
  form.name = row.name
  form.scope = {
    mode: row.scope?.mode ?? 'all',
    deviceType: row.scope?.deviceType,
    deviceIds: row.scope?.deviceIds ? [...row.scope.deviceIds] : undefined
  }
  form.metric = row.metric
  form.operator = row.operator
  form.threshold = row.threshold
  form.durationSec = row.durationSec
  form.level = row.level
  form.enabled = row.enabled
  form.cooldownSec = row.cooldownSec
  dialogVisible.value = true
}

function resetForm(): void {
  formRef.value?.clearValidate()
  form.name = ''
  form.scope = { mode: 'all' }
  form.metric = 'co2'
  form.operator = 'gt'
  form.threshold = DEFAULT_THRESHOLD.co2
  form.durationSec = 300
  form.level = 'warn'
  form.enabled = true
  form.cooldownSec = 600
}

function buildPayload(): CreateRuleDto {
  const scope: RuleScope = { mode: form.scope.mode }
  if (form.scope.mode === 'type') scope.deviceType = form.scope.deviceType
  if (form.scope.mode === 'ids') scope.deviceIds = [...(form.scope.deviceIds ?? [])]
  return {
    name: form.name.trim(),
    scope,
    metric: form.metric,
    operator: form.operator,
    threshold: form.threshold,
    durationSec: form.durationSec,
    level: form.level,
    enabled: form.enabled,
    cooldownSec: form.cooldownSec
  }
}

async function handleSubmit(): Promise<void> {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    if (editing.value) {
      await ruleApi.updateRule(editingId.value, buildPayload())
      ElMessage.success('规则已更新')
    } else {
      await ruleApi.createRule(buildPayload())
      ElMessage.success('规则已创建')
    }
    dialogVisible.value = false
    await load()
  } catch {
    // 统一提示
  } finally {
    submitting.value = false
  }
}

async function handleToggle(row: RuleView, enabled: boolean): Promise<void> {
  togglingId.value = row.id
  try {
    const updated = await ruleApi.updateRule(row.id, { enabled })
    const idx = rules.value.findIndex((r) => r.id === row.id)
    if (idx >= 0) rules.value[idx] = updated
    ElMessage.success(enabled ? '规则已启用' : '规则已停用')
  } catch {
    // 回滚开关状态
    await load()
  } finally {
    togglingId.value = ''
  }
}

async function handleDelete(row: RuleView): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定删除规则「${row.name}」吗？该操作不可恢复。`, '删除规则', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning'
    })
  } catch {
    return
  }
  try {
    await ruleApi.deleteRule(row.id)
    ElMessage.success('规则已删除')
    await load()
  } catch {
    // 统一提示
  }
}

onMounted(async () => {
  await Promise.all([load(), loadDevices()])
})
</script>

<style scoped>
.table-panel {
  padding: 6px 14px 14px;
}

.rule-name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.cond {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 13px;
}

.cond-metric {
  font-weight: 600;
}

.cond-op {
  color: var(--text-sub);
}

.cond-val {
  font-weight: 650;
  color: var(--text-main);
}

.unit {
  font-size: 11px;
  color: var(--text-dim);
}

.threshold-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.unit-badge {
  min-width: 54px;
  padding: 5px 10px;
  text-align: center;
  border-radius: 8px;
  border: 1px solid rgba(56, 189, 248, 0.28);
  background: rgba(56, 189, 248, 0.09);
  color: #7dd3fc;
  font-family: var(--font-mono);
  font-size: 12.5px;
}

.suffix-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.suffix {
  font-size: 11.5px;
  color: var(--text-dim);
}

:deep(.el-form-item__label) {
  color: var(--text-sub);
  font-size: 12.5px;
}
</style>
