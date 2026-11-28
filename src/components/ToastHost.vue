<script setup lang="ts">
import { useToast } from '@/composables/useToast'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { toasts, dismiss } = useToast()

function runAction(id: number) {
  const item = toasts.value.find(toast => toast.id === id)
  if (!item?.action) return
  item.action.handler()
  // handler 可能显示新的 toast（如“已撤销”），只关闭当前这条
  if (toasts.value.some(toast => toast.id === id)) dismiss(id)
}
</script>

<template>
  <Teleport to="body">
    <div class="toast-stack" aria-live="polite">
      <div
        v-for="item in toasts"
        :key="item.id"
        class="toast"
        :class="item.tone"
        :role="item.tone === 'error' ? 'alert' : 'status'"
      >
        <span class="toast-message">{{ item.message }}</span>
        <button v-if="item.action" class="toast-action" @click="runAction(item.id)">
          {{ item.action.label }}
        </button>
        <button class="toast-close" :aria-label="t('settings.close')" @click="dismiss(item.id)">&times;</button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  right: 24px;
  bottom: 80px;
  z-index: 400;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  width: min(420px, calc(100vw - 48px));
  pointer-events: none;
}

.toast {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 100%;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-left: 3px solid var(--accent);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text);
  font-size: 0.85rem;
  box-shadow: var(--shadow-lg);
  pointer-events: auto;
  animation: toast-in 0.18s ease-out;
}

.toast.success {
  border-left-color: var(--success);
}

.toast.error {
  border-left-color: var(--danger);
}

.toast.warning {
  border-left-color: var(--warning);
}

.toast-message {
  flex: 1;
  min-width: 0;
  line-height: 1.5;
  word-break: break-word;
}

.toast-action {
  flex: none;
  padding: 4px 10px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent);
  font-size: 0.8rem;
  cursor: pointer;
}

.toast-action:hover {
  background: var(--accent);
  color: var(--accent-contrast);
}

.toast-close {
  flex: none;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted);
  font-size: 0.95rem;
  cursor: pointer;
}

.toast-close:hover {
  background: var(--surface-2);
  color: var(--text);
}

@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
