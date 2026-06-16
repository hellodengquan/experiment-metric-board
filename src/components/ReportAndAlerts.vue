<template>
  <div class="ra-panel">
    <div class="panel-header">
      <h3 class="panel-title">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="title-icon">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        报告导出 & 告警钩子
      </h3>
    </div>

    <div class="ra-body">
      <div class="section-block">
        <div class="block-label">导出报告</div>
        <div class="export-actions">
          <button class="export-btn json" @click="doExportJSON">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="eb-icon">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            JSON 完整报告
          </button>
          <button class="export-btn csv" @click="doExportCSV">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="eb-icon">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/>
              <polyline points="10 9 9 9 8 9"/>
            </svg>
            CSV 指标明细
          </button>
          <div class="export-status" v-if="lastExport">
            <svg viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2" class="ok-icon">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
              <polyline points="22 4 12 14.01 9 11.01"/>
            </svg>
            {{ lastExport }}
          </div>
        </div>
      </div>

      <div class="section-block">
        <div class="block-label">告警规则</div>
        <div class="alert-rules">
          <label class="rule-item">
            <input type="checkbox" v-model="alertRules.negativeSignificant" />
            <span class="rule-check"></span>
            <span class="rule-content">
              <span class="rule-name">负向指标显著告警</span>
              <span class="rule-desc">任一组核心指标出现显著负向</span>
            </span>
          </label>
          <label class="rule-item">
            <input type="checkbox" v-model="alertRules.positiveSignificant" />
            <span class="rule-check"></span>
            <span class="rule-content">
              <span class="rule-name">正向指标显著通知</span>
              <span class="rule-desc">任一组核心指标出现显著正向</span>
            </span>
          </label>
          <label class="rule-item">
            <input type="checkbox" v-model="alertRules.sampleInsufficient" />
            <span class="rule-check"></span>
            <span class="rule-content">
              <span class="rule-name">样本量不足提醒</span>
              <span class="rule-desc">当前样本量低于建议值 80%</span>
            </span>
          </label>
          <label class="rule-item">
            <input type="checkbox" v-model="alertRules.dailySummary" />
            <span class="rule-check"></span>
            <span class="rule-content">
              <span class="rule-name">每日实验摘要</span>
              <span class="rule-desc">每日 10:00 自动推送实验简报</span>
            </span>
          </label>
        </div>
      </div>

      <div class="section-block">
        <div class="block-label">通知渠道</div>
        <div class="channel-chips">
          <label
            :class="['channel-chip', { active: channels.email }]"
            @click="toggleChannel('email')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ch-icon">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
              <polyline points="22,6 12,13 2,6"/>
            </svg>
            邮件
          </label>
          <label
            :class="['channel-chip', { active: channels.dingtalk }]"
            @click="toggleChannel('dingtalk')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ch-icon">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
            钉钉
          </label>
          <label
            :class="['channel-chip', { active: channels.lark }]"
            @click="toggleChannel('lark')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ch-icon">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            飞书
          </label>
          <label
            :class="['channel-chip', { active: channels.webhook }]"
            @click="toggleChannel('webhook')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ch-icon">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
              <polyline points="15 3 21 3 21 9"/>
              <line x1="10" y1="14" x2="21" y2="3"/>
            </svg>
            Webhook
          </label>
        </div>
        <div class="webhook-row" v-if="channels.webhook">
          <input
            type="text"
            class="wh-input"
            placeholder="输入 Webhook URL (例: https://oapi.dingtalk.com/robot/send?access_token=xxx)"
            v-model="webhookUrl"
          />
        </div>
      </div>

      <div class="panel-actions">
        <button class="btn btn-secondary" @click="testAlert">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="btn-icon">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
            <polyline points="22 4 12 14.01 9 11.01"/>
          </svg>
          测试发送
        </button>
        <button class="btn btn-primary" :disabled="saving" @click="saveConfig">
          {{ saving ? '保存中...' : '保存配置' }}
        </button>
      </div>
      <div class="save-status" v-if="saveMsg">
        {{ saveMsg }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { buildReportData, exportJSON, exportCSV, triggerAlert } from '../services/api.js'

const props = defineProps({
  experiment: { type: Object, required: true },
  groups: { type: Array, required: true },
  metrics: { type: Array, required: true }
})

const alertRules = reactive({
  negativeSignificant: true,
  positiveSignificant: false,
  sampleInsufficient: true,
  dailySummary: false
})

const channels = reactive({
  email: true,
  dingtalk: false,
  lark: true,
  webhook: false
})

const webhookUrl = ref('')
const lastExport = ref('')
const saving = ref(false)
const saveMsg = ref('')

function toggleChannel(key) {
  channels[key] = !channels[key]
}

function doExportJSON() {
  const data = buildReportData(props.experiment, props.groups, props.metrics)
  exportJSON(data)
  lastExport.value = 'JSON 报告已导出 · ' + new Date().toLocaleTimeString()
  setTimeout(() => (lastExport.value = ''), 4000)
}

function doExportCSV() {
  exportCSV(props.metrics, props.groups)
  lastExport.value = 'CSV 明细已导出 · ' + new Date().toLocaleTimeString()
  setTimeout(() => (lastExport.value = ''), 4000)
}

async function testAlert() {
  saving.value = true
  try {
    const res = await triggerAlert(props.experiment.id, 'test', {
      message: '测试告警 - AB实验指标仪表盘',
      time: new Date().toISOString()
    })
    saveMsg.value = res ? '✓ 测试告警发送成功' : '✗ 发送失败，请检查配置'
  } catch (e) {
    saveMsg.value = '✗ 发送失败: ' + e.message
  } finally {
    saving.value = false
    setTimeout(() => (saveMsg.value = ''), 4000)
  }
}

async function saveConfig() {
  saving.value = true
  try {
    await triggerAlert(props.experiment.id, 'config', {
      alertRules: { ...alertRules },
      channels: { ...channels },
      webhookUrl: webhookUrl.value
    })
    saveMsg.value = '✓ 告警配置已保存'
  } finally {
    saving.value = false
    setTimeout(() => (saveMsg.value = ''), 3000)
  }
}
</script>

<style scoped>
.ra-panel {
  background: white;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
  color: #1f2937;
  margin: 0 0 20px;
}

.title-icon { width: 18px; height: 18px; color: #f59e0b; }

.ra-body { display: flex; flex-direction: column; gap: 18px; }

.section-block {
  padding: 16px 0;
  border-top: 1px solid #f3f4f6;
}
.section-block:first-of-type { border-top: none; padding-top: 0; }

.block-label {
  font-size: 12px;
  font-weight: 700;
  color: #374151;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 12px;
}

.export-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.export-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.15s ease;
  border: none;
}
.export-btn.json {
  background: #ede9fe;
  color: #6d28d9;
}
.export-btn.json:hover {
  background: #ddd6fe;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(109, 40, 217, 0.15);
}
.export-btn.csv {
  background: #dcfce7;
  color: #15803d;
}
.export-btn.csv:hover {
  background: #bbf7d0;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(21, 128, 61, 0.15);
}

.eb-icon { width: 16px; height: 16px; }

.export-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #059669;
  padding: 6px 12px;
  background: #d1fae5;
  border-radius: 8px;
}
.ok-icon { width: 14px; height: 14px; }

.alert-rules {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rule-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 14px;
  background: #fafafa;
  border: 1px solid #f3f4f6;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.15s;
}
.rule-item:hover { background: #f3f4f6; }
.rule-item input { display: none; }
.rule-item input:checked + .rule-check {
  background: #3b82f6;
  border-color: #3b82f6;
}
.rule-item input:checked + .rule-check::after {
  content: '✓';
  color: white;
  font-size: 11px;
  line-height: 1.2;
  font-weight: 700;
}

.rule-check {
  width: 18px;
  height: 18px;
  border: 2px solid #d1d5db;
  border-radius: 5px;
  background: white;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
}

.rule-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.rule-name {
  font-size: 13px;
  font-weight: 600;
  color: #1f2937;
}

.rule-desc {
  font-size: 11px;
  color: #6b7280;
}

.channel-chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.channel-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s;
  user-select: none;
}
.channel-chip:hover { background: #f3f4f6; }
.channel-chip.active {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #1d4ed8;
}

.ch-icon { width: 14px; height: 14px; }

.webhook-row {
  margin-top: 10px;
}

.wh-input {
  width: 100%;
  padding: 9px 14px;
  font-size: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fafafa;
  font-family: 'SF Mono', Monaco, monospace;
}
.wh-input:focus {
  outline: none;
  border-color: #3b82f6;
  background: white;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}

.panel-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 16px;
  border-top: 1px solid #f3f4f6;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 18px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
  border: none;
}

.btn-icon { width: 14px; height: 14px; }

.btn-secondary {
  background: #f9fafb;
  color: #374151;
  border: 1px solid #e5e7eb;
}
.btn-secondary:hover { background: #f3f4f6; }

.btn-primary {
  background: #3b82f6;
  color: white;
}
.btn-primary:hover:not(:disabled) {
  background: #2563eb;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
}
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

.save-status {
  margin-top: 10px;
  text-align: right;
  font-size: 12px;
  font-weight: 600;
  color: #059669;
}
</style>
