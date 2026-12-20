<template>
  <div class="page reports-page">
    <div class="page-header">
      <div>
        <h2>AI 日报</h2>
        <div class="sub">汇总近 24 小时环境数据和告警概况，大模型不可用时使用模板</div>
      </div>
      <div class="toolbar">
        <el-button :icon="Refresh" :disabled="generating" @click="loadReports">刷新列表</el-button>
        <el-button type="primary" :icon="MagicStick" :loading="generating" @click="handleGenerate">
          {{ generating ? '生成中…' : '生成今日日报' }}
        </el-button>
      </div>
    </div>

    <div class="reports-body">
      <!-- 左侧日期列表 -->
      <aside class="panel report-list">
        <div class="list-head">
          <span class="panel-title">历史日报</span>
          <span class="text-dim count">{{ reports.length }}</span>
        </div>
        <div v-loading="listLoading" class="list-scroll">
          <button
            v-for="r in reports"
            :key="r.id"
            class="report-item"
            :class="{ active: r.id === activeId }"
            @click="selectReport(r)"
          >
            <div class="item-date mono">{{ r.date }}</div>
            <div class="item-meta">
              <el-tag size="small" :type="r.generatedBy === 'llm' ? 'success' : 'info'" effect="plain">
                {{ r.generatedBy === 'llm' ? 'LLM' : '模板' }}
              </el-tag>
              <span class="text-dim">{{ formatDate(r.createdAt) }}</span>
            </div>
          </button>
          <el-empty v-if="!listLoading && reports.length === 0" description="暂无日报" :image-size="64" />
        </div>
      </aside>

      <!-- 右侧正文 -->
      <section class="panel report-content">
        <div class="content-head">
          <div class="content-title">
            <span class="panel-title">{{ activeReport ? `${activeReport.date} 日报` : '日报预览' }}</span>
            <span v-if="activeReport?.model" class="model-tag mono">{{ activeReport.model }}</span>
          </div>
          <span v-if="activeReport" class="text-dim created">生成于 {{ formatDateTime(activeReport.createdAt) }}</span>
        </div>

        <div v-loading="generating || detailLoading" class="markdown-scroll">
          <div v-if="activeReport" class="markdown-body" v-html="renderedHtml"></div>
          <div v-else-if="generating" class="generating-hint">
            <el-icon class="spin"><Loading /></el-icon>
            <p>正在汇总数据并生成日报，最长约需 30 秒…</p>
          </div>
          <el-empty v-else description="请选择左侧日报，或点击「生成今日日报」" :image-size="90" />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Loading, MagicStick, Refresh } from '@element-plus/icons-vue'
import { reportApi } from '@/api'
import type { DailyReport } from '@/types'
import { formatDate, formatDateTime } from '@/utils/format'
import { renderMarkdown } from '@/utils/markdown'

const reports = ref<reportApi.ReportSummary[]>([])
const activeId = ref('')
const activeReport = ref<DailyReport | null>(null)
const detailLoading = ref(false)
const listLoading = ref(false)
const generating = ref(false)

let timeoutTimer: number | null = null

const renderedHtml = computed(() => (activeReport.value ? renderMarkdown(activeReport.value.markdown) : ''))

async function selectReport(r: reportApi.ReportSummary): Promise<void> {
  activeId.value = r.id
  detailLoading.value = true
  try {
    const detail = await reportApi.getReport(r.date)
    if (activeId.value === r.id) activeReport.value = detail
  } catch {
    if (activeId.value === r.id) activeReport.value = null
  } finally {
    if (activeId.value === r.id) detailLoading.value = false
  }
}

async function loadReports(): Promise<void> {
  listLoading.value = true
  try {
    const list = await reportApi.listReports(10)
    reports.value = list
    const selected = list.find((r) => r.id === activeId.value) ?? list[0]
    if (selected) await selectReport(selected)
    else activeReport.value = null
  } catch {
    reports.value = []
  } finally {
    listLoading.value = false
  }
}

async function handleGenerate(): Promise<void> {
  if (generating.value) return
  generating.value = true
  // 30 秒超时提示（请求本身仍在进行，仅用于提醒用户）
  if (timeoutTimer !== null) window.clearTimeout(timeoutTimer)
  timeoutTimer = window.setTimeout(() => {
    if (generating.value) {
      ElMessage.warning('日报生成超过 30 秒，大模型仍在处理，请稍候…')
    }
  }, 30000)

  try {
    const report = await reportApi.generateDailyReport(formatDate(new Date()))
    ElMessage.success('日报生成成功')
    // 插入或替换当天日报并选中
    const idx = reports.value.findIndex((r) => r.id === report.id)
    if (idx >= 0) {
      reports.value[idx] = report
    } else {
      reports.value = [report, ...reports.value].slice(0, 10)
    }
    activeId.value = report.id
    activeReport.value = report
    detailLoading.value = false
    if (report.generatedBy === 'template') {
      ElMessage.info('当前未配置大模型，已使用模板降级生成')
    }
  } catch {
    // 统一提示
  } finally {
    generating.value = false
    if (timeoutTimer !== null) {
      window.clearTimeout(timeoutTimer)
      timeoutTimer = null
    }
  }
}

onMounted(() => void loadReports())

onBeforeUnmount(() => {
  if (timeoutTimer !== null) window.clearTimeout(timeoutTimer)
})
</script>

<style scoped>
.reports-page {
  height: 100%;
}

.reports-body {
  flex: 1;
  display: grid;
  grid-template-columns: 244px minmax(0, 1fr);
  gap: 16px;
  min-height: 0;
}

/* ===== 列表 ===== */
.report-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-soft);
}

.count {
  font-size: 11.5px;
}

.list-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
}

.report-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: rgba(10, 18, 31, 0.42);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease;
}

.report-item:hover {
  background: rgba(56, 189, 248, 0.08);
}

.report-item.active {
  border-color: rgba(56, 189, 248, 0.5);
  background: rgba(56, 189, 248, 0.12);
}

.item-date {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-main);
  letter-spacing: 0.04em;
}

.item-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
}

/* ===== 正文 ===== */
.report-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.content-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border-soft);
  flex-wrap: wrap;
}

.content-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.model-tag {
  font-size: 11px;
  color: var(--text-dim);
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(120, 160, 220, 0.1);
  border: 1px solid var(--border-soft);
}

.created {
  font-size: 11.5px;
}

.markdown-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 20px 22px 32px;
  min-height: 0;
}

.generating-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 60px 0;
  color: var(--text-sub);
  font-size: 13px;
}

.spin {
  font-size: 22px;
  animation: spin 1.1s linear infinite;
  color: var(--brand);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* Markdown 排版 */
.markdown-body {
  font-size: 14px;
  line-height: 1.78;
  color: var(--text-main);
  max-width: 900px;
}

.markdown-body :deep(h1) {
  font-size: 22px;
  font-weight: 700;
  margin: 4px 0 16px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-soft);
  background: linear-gradient(92deg, #ffffff, #7dd3fc);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.markdown-body :deep(h2) {
  font-size: 17px;
  font-weight: 650;
  margin: 26px 0 12px;
  padding-left: 10px;
  border-left: 3px solid var(--brand);
  color: var(--text-main);
}

.markdown-body :deep(h3) {
  font-size: 15px;
  font-weight: 600;
  margin: 20px 0 10px;
  color: #cfe3fb;
}

.markdown-body :deep(p) {
  margin: 10px 0;
  color: #d3e0f2;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  margin: 10px 0;
  padding-left: 22px;
}

.markdown-body :deep(li) {
  margin: 5px 0;
}

.markdown-body :deep(li::marker) {
  color: var(--brand);
}

.markdown-body :deep(strong) {
  color: #ffffff;
  font-weight: 650;
}

.markdown-body :deep(em) {
  color: #a5c8ea;
}

.markdown-body :deep(a) {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.markdown-body :deep(code) {
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(56, 189, 248, 0.12);
  color: #7dd3fc;
  font-family: var(--font-mono);
  font-size: 12.5px;
}

.markdown-body :deep(pre) {
  margin: 14px 0;
  padding: 14px 16px;
  border-radius: 10px;
  background: rgba(4, 10, 20, 0.75);
  border: 1px solid var(--border-soft);
  overflow-x: auto;
}

.markdown-body :deep(pre code) {
  background: none;
  padding: 0;
  color: #cfe3fb;
}

.markdown-body :deep(blockquote) {
  margin: 14px 0;
  padding: 10px 16px;
  border-left: 3px solid rgba(56, 189, 248, 0.55);
  background: rgba(56, 189, 248, 0.06);
  border-radius: 0 8px 8px 0;
  color: var(--text-sub);
}

.markdown-body :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 16px 0;
  font-size: 13px;
}

.markdown-body :deep(th),
.markdown-body :deep(td) {
  padding: 9px 12px;
  border: 1px solid rgba(120, 160, 220, 0.18);
  text-align: left;
}

.markdown-body :deep(th) {
  background: rgba(120, 160, 220, 0.1);
  color: var(--text-sub);
  font-weight: 600;
}

.markdown-body :deep(tr:nth-child(even) td) {
  background: rgba(120, 160, 220, 0.04);
}

.markdown-body :deep(hr) {
  border: none;
  border-top: 1px solid var(--border-soft);
  margin: 22px 0;
}

@media (max-width: 960px) {
  .reports-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .report-list {
    max-height: 200px;
  }
}
</style>
