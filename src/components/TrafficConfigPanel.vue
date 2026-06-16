<template>
  <div class="traffic-panel">
    <div class="panel-header">
      <div class="panel-title-row">
        <h3 class="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="title-icon">
            <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
          </svg>
          流量分配与灰度策略
        </h3>
        <span class="saved-tag" v-if="config">已加载</span>
      </div>
      <p class="panel-sub">调整实验组流量占比与灰度发布策略</p>
    </div>

    <div class="config-body" v-if="config">
      <div class="config-section">
        <div class="section-label">总流量占比</div>
        <div class="total-traffic-row">
          <input
            type="range"
            class="traffic-range"
            :value="localConfig.totalTraffic"
            min="0"
            max="100"
            step="1"
            @input="onTotalChange"
          />
          <span class="traffic-value">{{ localConfig.totalTraffic }}%</span>
        </div>
      </div>

      <div class="config-section">
        <div class="section-label">实验组流量分配</div>
        <div class="groups-traffic">
          <div v-for="g in localConfig.groups" :key="g.id" class="gt-item">
            <div class="gt-head">
              <span class="gt-dot" :style="{ backgroundColor: g.color }"></span>
              <span class="gt-name">{{ g.name }}</span>
              <span class="gt-val">{{ g.traffic }}%</span>
            </div>
            <input
              type="range"
              class="gt-range"
              :value="g.traffic"
              min="0"
              max="100"
              step="1"
              @input="onGroupTraffic(g.id, $event.target.value)"
            />
          </div>
        </div>
        <div class="traffic-total-check" :class="{ invalid: !trafficValid }">
          合计: {{ totalGroupTraffic }}%
          <span v-if="!trafficValid"> (需等于100%)</span>
        </div>
      </div>

      <div class="config-section">
        <div class="section-label">灰度发布策略</div>
        <div class="gray-card">
          <div class="gray-type-row">
            <span class="gray-type-label">策略类型</span>
            <select v-model="localConfig.grayStrategy.type" class="gray-select">
              <option value="canary">金丝雀发布</option>
              <option value="linear">线性放量</option>
              <option value="instant">全量发布</option>
            </select>
          </div>
          <div class="gray-stages" v-if="localConfig.grayStrategy.type !== 'instant'">
            <div
              v-for="(stage, idx) in localConfig.grayStrategy.stages"
              :key="idx"
              class="stage-item"
            >
              <span class="stage-num">阶段{{ idx + 1 }}</span>
              <div class="stage-inputs">
                <div class="stage-field">
                  <label>流量</label>
                  <input
                    type="number"
                    class="stage-input"
                    v-model.number="stage.percent"
                    min="0" max="100"
                  />
                  <span>%</span>
                </div>
                <div class="stage-field">
                  <label>观察时长</label>
                  <input
                    type="number"
                    class="stage-input"
                    :value="Math.round(stage.duration / 3600)"
                    @input="stage.duration = Number($event.target.value) * 3600"
                    min="0"
                  />
                  <span>小时</span>
                </div>
              </div>
              <button
                v-if="localConfig.grayStrategy.stages.length > 1"
                class="stage-del"
                @click="removeStage(idx)"
              >×</button>
            </div>
            <button class="add-stage-btn" @click="addStage">+ 添加阶段</button>
          </div>
          <div class="gray-options">
            <label class="opt-check">
              <input
                type="checkbox"
                v-model="localConfig.grayStrategy.rollbackOnNegative"
              />
              <span>负向指标自动回滚</span>
            </label>
            <div class="opt-field">
              <label>自动暂停阈值</label>
              <input
                type="number"
                class="opt-input"
                :value="(localConfig.grayStrategy.autoPauseThreshold * 100).toFixed(1)"
                step="0.1"
                @input="localConfig.grayStrategy.autoPauseThreshold = Number($event.target.value) / 100"
              />
              <span>%</span>
            </div>
          </div>
        </div>
      </div>

      <div class="config-section">
        <div class="section-header-row">
          <div class="section-label">
            用户属性细粒度切分
            <span v-if="piiDetected" class="pii-badge" title="检测到潜在 PII 字段，已自动脱敏">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="pii-icon">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
              PII 保护中
            </span>
          </div>
          <button class="add-rule-btn" @click="addAttributeRule">+ 添加规则</button>
        </div>
        <div class="attr-rules">
          <div v-if="localConfig.userAttributeRules.length === 0" class="empty-rules">
            暂无属性规则，点击上方按钮添加
          </div>
          <div
            v-for="(rule, idx) in localConfig.userAttributeRules"
            :key="idx"
            class="attr-rule"
            :class="{ 'rule-pii': isPIIField(rule.attribute) }"
          >
            <select v-model="rule.attribute" class="attr-select" :class="{ 'select-pii': isPIIField(rule.attribute) }">
              <option value="age">年龄</option>
              <option value="region">地域</option>
              <option value="device">设备类型</option>
              <option value="os">操作系统</option>
              <option value="userLevel">用户等级</option>
              <option value="registerDays">注册天数</option>
              <option value="gender">性别</option>
              <optgroup label="⚠️ 敏感字段（自动脱敏）">
                <option value="phone">手机号</option>
                <option value="email">邮箱</option>
                <option value="id_card">身份证</option>
                <option value="name">姓名</option>
                <option value="ip">IP 地址</option>
                <option value="birthday">生日</option>
              </optgroup>
            </select>
            <select v-model="rule.operator" class="attr-select op">
              <option value="eq">等于</option>
              <option value="neq">不等于</option>
              <option value="gt">大于</option>
              <option value="gte">大于等于</option>
              <option value="lt">小于</option>
              <option value="lte">小于等于</option>
              <option value="between">介于</option>
              <option value="in">包含</option>
              <option value="notIn">不包含</option>
            </select>
            <template v-if="rule.operator === 'between'">
              <input
                type="text"
                v-model="rule.value[0]"
                class="attr-input"
                placeholder="起始"
              />
              <span class="attr-sep">~</span>
              <input
                type="text"
                v-model="rule.value[1]"
                class="attr-input"
                placeholder="结束"
              />
            </template>
            <template v-else-if="rule.operator === 'in' || rule.operator === 'notIn'">
              <input
                type="text"
                :value="Array.isArray(rule.value) ? rule.value.join(', ') : rule.value"
                @input="rule.value = $event.target.value.split(',').map(s => s.trim()).filter(Boolean)"
                class="attr-input wide"
                placeholder="多个值用逗号分隔"
              />
            </template>
            <template v-else>
              <input
                type="text"
                v-model="rule.value"
                class="attr-input"
                placeholder="值"
              />
            </template>
            <button class="del-rule-btn" @click="removeAttributeRule(idx)" title="删除">×</button>
          </div>
        </div>
      </div>

      <div class="config-section">
        <div class="section-label">实验过滤条件</div>
        <div class="filter-chips">
          <div class="filter-chip">
            <span class="chip-label">最低版本</span>
            <span class="chip-value">{{ localConfig.filters.minVersion }}</span>
          </div>
          <div class="filter-chip">
            <span class="chip-label">生效区域</span>
            <span class="chip-value">{{ localConfig.filters.regions.join(', ') }}</span>
          </div>
          <div class="filter-chip">
            <span class="chip-label">用户分群</span>
            <span class="chip-value">{{ localConfig.filters.userSegments.join(', ') }}</span>
          </div>
        </div>
      </div>

      <div class="config-actions">
        <button class="btn btn-secondary" @click="resetConfig">重置</button>
        <button class="btn btn-primary" :disabled="!trafficValid || saving" @click="saveConfig">
          <span v-if="saving">保存中...</span>
          <span v-else>保存配置</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { updateTrafficConfig } from '../services/api.js'
import { isPIIField, maskTrafficRulePII, scanObjectForPII, defaultPIIMasker } from '../utils/piiMask.js'

const props = defineProps({
  experimentId: { type: String, required: true },
  config: { type: Object, default: null },
  autoMaskPII: { type: Boolean, default: true }
})

const emit = defineEmits(['updated', 'pii-detected'])

const localConfig = reactive({
  totalTraffic: 0,
  groups: [],
  grayStrategy: {
    type: 'canary',
    stages: [],
    rollbackOnNegative: true,
    autoPauseThreshold: -0.05
  },
  userAttributeRules: [],
  filters: {
    minVersion: '1.0.0',
    regions: [],
    userSegments: []
  }
})

const saving = ref(false)
const maskedConfig = ref(null)

const piiFindings = computed(() => {
  return scanObjectForPII({ userAttributeRules: localConfig.userAttributeRules })
})

const piiDetected = computed(() => piiFindings.value.length > 0)

watch(() => props.config, (cfg) => {
  if (cfg) {
    const parsed = JSON.parse(JSON.stringify(cfg))
    if (props.autoMaskPII && parsed.userAttributeRules) {
      parsed.userAttributeRules = parsed.userAttributeRules.map(rule => maskTrafficRulePII(rule))
    }
    Object.assign(localConfig, parsed)
  }
}, { immediate: true, deep: true })

watch(piiFindings, (findings) => {
  if (findings.length > 0) {
    emit('pii-detected', { findings, autoMasked: props.autoMaskPII })
  }
}, { deep: true })

const totalGroupTraffic = computed(() => {
  return localConfig.groups.reduce((s, g) => s + Number(g.traffic || 0), 0)
})

const trafficValid = computed(() => {
  return totalGroupTraffic.value === 100
})

function onTotalChange(e) {
  localConfig.totalTraffic = Number(e.target.value)
}

function onGroupTraffic(id, val) {
  const g = localConfig.groups.find(x => x.id === id)
  if (g) g.traffic = Number(val)
}

function addStage() {
  const last = localConfig.grayStrategy.stages[localConfig.grayStrategy.stages.length - 1]
  const nextPercent = Math.min(100, (last?.percent || 0) + 20)
  localConfig.grayStrategy.stages.push({
    percent: nextPercent,
    duration: 86400
  })
}

function removeStage(idx) {
  localConfig.grayStrategy.stages.splice(idx, 1)
}

function addAttributeRule() {
  localConfig.userAttributeRules.push({
    attribute: 'age',
    operator: 'between',
    value: [18, 45]
  })
}

function removeAttributeRule(idx) {
  localConfig.userAttributeRules.splice(idx, 1)
}

function resetConfig() {
  if (props.config) {
    Object.assign(localConfig, JSON.parse(JSON.stringify(props.config)))
  }
}

function getMaskedConfig() {
  const config = JSON.parse(JSON.stringify(localConfig))
  if (props.autoMaskPII && config.userAttributeRules) {
    config.userAttributeRules = config.userAttributeRules.map(rule => maskTrafficRulePII(rule))
  }
  return config
}

function exportMasked() {
  const config = getMaskedConfig()
  const findings = scanObjectForPII({ userAttributeRules: localConfig.userAttributeRules })
  return {
    config,
    piiInfo: {
      detected: findings.length > 0,
      findings,
      fields: findings.map(f => ({ field: f.field, type: f.piiType }))
    }
  }
}

async function saveConfig() {
  saving.value = true
  try {
    const configToSave = getMaskedConfig()
    maskedConfig.value = configToSave
    await updateTrafficConfig(props.experimentId, configToSave)
    emit('updated', configToSave)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.traffic-panel {
  background: white;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.panel-header { margin-bottom: 20px; }

.panel-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
  color: #1f2937;
  margin: 0;
}

.title-icon { width: 18px; height: 18px; color: #3b82f6; }

.saved-tag {
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 600;
  background: #d1fae5;
  color: #059669;
  border-radius: 10px;
}

.panel-sub {
  font-size: 12px;
  color: #6b7280;
  margin: 0;
}

.config-section {
  padding: 16px 0;
  border-top: 1px solid #f3f4f6;
}

.section-label {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  margin-bottom: 12px;
}

.total-traffic-row {
  display: flex;
  align-items: center;
  gap: 16px;
}

.traffic-range {
  flex: 1;
  -webkit-appearance: none;
  height: 6px;
  background: #e5e7eb;
  border-radius: 3px;
  outline: none;
}
.traffic-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  background: #3b82f6;
  border: 3px solid white;
  border-radius: 50%;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
}

.traffic-value {
  font-size: 18px;
  font-weight: 700;
  color: #3b82f6;
  font-family: 'SF Mono', Monaco, monospace;
  min-width: 52px;
  text-align: right;
}

.groups-traffic {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 10px;
}

.gt-item { padding: 8px 0; }

.gt-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.gt-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.gt-name {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  flex: 1;
}

.gt-val {
  font-size: 14px;
  font-weight: 700;
  font-family: 'SF Mono', Monaco, monospace;
  color: #1f2937;
}

.gt-range {
  width: 100%;
  -webkit-appearance: none;
  height: 5px;
  background: #e5e7eb;
  border-radius: 3px;
  outline: none;
}
.gt-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  background: #6b7280;
  border: 2px solid white;
  border-radius: 50%;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}

.traffic-total-check {
  font-size: 12px;
  font-weight: 600;
  color: #10b981;
  text-align: right;
}
.traffic-total-check.invalid { color: #ef4444; }

.gray-card {
  background: #fafafa;
  border-radius: 12px;
  padding: 16px;
  border: 1px solid #f3f4f6;
}

.gray-type-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.gray-type-label {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
}

.gray-select {
  padding: 6px 32px 6px 12px;
  font-size: 13px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: white;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='3'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 10px center;
}

.gray-stages {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 14px;
}

.stage-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: white;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
}

.stage-num {
  font-size: 11px;
  font-weight: 700;
  color: #6b7280;
  background: #f3f4f6;
  padding: 2px 8px;
  border-radius: 4px;
  min-width: 52px;
  text-align: center;
}

.stage-inputs {
  display: flex;
  gap: 16px;
  flex: 1;
}

.stage-field {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #6b7280;
}

.stage-input {
  width: 68px;
  padding: 5px 8px;
  font-size: 13px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-family: 'SF Mono', Monaco, monospace;
}

.stage-del {
  width: 24px;
  height: 24px;
  border: none;
  background: #fee2e2;
  color: #ef4444;
  border-radius: 6px;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  transition: all 0.15s;
}
.stage-del:hover { background: #fecaca; }

.add-stage-btn {
  padding: 8px 14px;
  font-size: 12px;
  font-weight: 600;
  color: #3b82f6;
  background: #eff6ff;
  border: 1px dashed #93c5fd;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s;
}
.add-stage-btn:hover { background: #dbeafe; }

.gray-options {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding-top: 14px;
  border-top: 1px dashed #e5e7eb;
}

.opt-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #374151;
  cursor: pointer;
}
.opt-check input { accent-color: #3b82f6; }

.opt-field {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #6b7280;
}

.opt-input {
  width: 72px;
  padding: 5px 8px;
  font-size: 13px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-family: 'SF Mono', Monaco, monospace;
}

.section-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.add-rule-btn {
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  color: #3b82f6;
  background: #eff6ff;
  border: 1px dashed #93c5fd;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s;
}
.add-rule-btn:hover { background: #dbeafe; }

.attr-rules {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.empty-rules {
  padding: 20px;
  text-align: center;
  font-size: 12px;
  color: #9ca3af;
  background: #fafafa;
  border-radius: 8px;
  border: 1px dashed #e5e7eb;
}

.attr-rule {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: #f9fafb;
  border-radius: 10px;
  border: 1px solid #f3f4f6;
}

.attr-select {
  padding: 6px 10px;
  font-size: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  background: white;
  color: #1f2937;
  cursor: pointer;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='3'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 8px center;
  padding-right: 28px;
}

.attr-select.op { min-width: 80px; }

.attr-input {
  flex: 1;
  min-width: 60px;
  padding: 6px 10px;
  font-size: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-family: 'SF Mono', Monaco, monospace;
}

.attr-input.wide { flex: 2; }

.attr-sep {
  font-size: 12px;
  color: #9ca3af;
}

.del-rule-btn {
  width: 26px;
  height: 26px;
  border: none;
  background: #fee2e2;
  color: #ef4444;
  border-radius: 6px;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  transition: all 0.15s;
  display: flex;
  align-items: center;
  justify-content: center;
}
.del-rule-btn:hover { background: #fecaca; }

.pii-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 10px;
  padding: 3px 8px;
  font-size: 10px;
  font-weight: 600;
  color: #059669;
  background: #d1fae5;
  border-radius: 10px;
  vertical-align: middle;
}

.pii-icon {
  width: 12px;
  height: 12px;
}

.rule-pii {
  border-left: 3px solid #10b981 !important;
  background: linear-gradient(to right, #ecfdf5, #f9fafb) !important;
}

.select-pii {
  border-color: #10b981 !important;
  background: #ecfdf5 !important;
  color: #065f46 !important;
}

.rule-pii::before {
  content: '🔒';
  position: absolute;
  right: 50px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 14px;
}

.attr-rule {
  position: relative;
}

.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.filter-chip {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px;
  background: #f9fafb;
  border-radius: 10px;
  border: 1px solid #f3f4f6;
}

.chip-label {
  font-size: 10px;
  font-weight: 600;
  color: #9ca3af;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.chip-value {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
}

.config-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 18px;
  margin-top: 10px;
  border-top: 1px solid #f3f4f6;
}

.btn {
  padding: 9px 20px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
  border: none;
}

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
.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
