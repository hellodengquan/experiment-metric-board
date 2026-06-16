<template>
  <div class="error-wrap">
    <div class="error-box">
      <div class="error-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <path d="M12 8v4M12 16h.01"/>
        </svg>
      </div>
      <div class="error-title">{{ title }}</div>
      <div class="error-msg">{{ message }}</div>
      <div class="error-actions" v-if="showRetry">
        <button class="retry-btn" @click="$emit('retry')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="retry-icon">
            <path d="M23 4v6h-6"/>
            <path d="M1 20v-6h6"/>
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
          </svg>
          重新加载
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  title: { type: String, default: '加载失败' },
  message: { type: String, default: '请检查网络连接后重试' },
  showRetry: { type: Boolean, default: true }
})
defineEmits(['retry'])
</script>

<style scoped>
.error-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  min-height: 200px;
}

.error-box {
  text-align: center;
  max-width: 420px;
}

.error-icon {
  width: 56px;
  height: 56px;
  margin: 0 auto 16px;
  color: #ef4444;
  background: #fee2e2;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.error-icon svg {
  width: 28px;
  height: 28px;
}

.error-title {
  font-size: 16px;
  font-weight: 700;
  color: #1f2937;
  margin-bottom: 6px;
}

.error-msg {
  font-size: 13px;
  color: #6b7280;
  line-height: 1.6;
  margin-bottom: 20px;
}

.retry-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 20px;
  background: #3b82f6;
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.retry-btn:hover {
  background: #2563eb;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
}

.retry-btn:active {
  transform: translateY(0);
}

.retry-icon {
  width: 14px;
  height: 14px;
}
</style>
