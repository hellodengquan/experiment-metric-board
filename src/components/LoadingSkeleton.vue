<template>
  <div class="skeleton" :style="{ height, width }">
    <div class="skeleton-inner" :class="{ rounded, circle }"></div>
  </div>
</template>

<script setup>
defineProps({
  width: { type: String, default: '100%' },
  height: { type: String, default: '20px' },
  rounded: { type: Boolean, default: true },
  circle: { type: Boolean, default: false }
})
</script>

<style scoped>
.skeleton {
  display: inline-block;
  vertical-align: middle;
  overflow: hidden;
  position: relative;
  background: #f3f4f6;
}

.skeleton-inner {
  width: 100%;
  height: 100%;
  background: linear-gradient(
    90deg,
    #f3f4f6 0%,
    #e5e7eb 50%,
    #f3f4f6 100%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
}

.rounded {
  border-radius: 6px;
}

.circle {
  border-radius: 50%;
}

@keyframes shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}
</style>
