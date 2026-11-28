<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useConfirm } from '@/composables/useConfirm'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { request, settle } = useConfirm()
const dialog = ref<HTMLElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)
let previousActive: HTMLElement | null = null

watch(request, async value => {
  if (value) {
    previousActive = document.activeElement as HTMLElement | null
    await nextTick()
    // 默认聚焦「取消」，避免误按 Enter 触发破坏性操作
    cancelButton.value?.focus()
    return
  }
  previousActive?.focus()
  previousActive = null
})

function cancel() {
  settle(false)
}

function confirm() {
  settle(true)
}

function onKeydown(e: KeyboardEvent) {
  if (!request.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    cancel()
    return
  }
  if (e.key !== 'Tab') return
  const focusable = Array.from(
    dialog.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []
  )
  if (focusable.length === 0) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || !dialog.value?.contains(active))) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && (active === last || !dialog.value?.contains(active))) {
    e.preventDefault()
    first.focus()
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="request" class="confirm-overlay" @click.self="cancel">
      <div
        ref="dialog"
        class="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        :aria-describedby="request.message ? 'confirm-message' : undefined"
        tabindex="-1"
      >
        <h2 id="confirm-title">{{ request.title }}</h2>
        <p v-if="request.message" id="confirm-message" class="confirm-message">{{ request.message }}</p>
        <div class="confirm-actions">
          <button ref="cancelButton" class="btn ghost" @click="cancel">
            {{ request.cancelLabel ?? t('common.cancel') }}
          </button>
          <button
            class="btn"
            :class="request.tone === 'primary' ? 'primary' : 'danger'"
            @click="confirm"
          >
            {{ request.confirmLabel ?? t('common.confirm') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
}

.confirm-dialog {
  width: min(400px, 100%);
  padding: 18px 20px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  animation: confirm-in 0.16s ease-out;
}

.confirm-dialog h2 {
  font-size: 0.98rem;
  color: var(--text);
}

.confirm-message {
  margin-top: 8px;
  color: var(--text-secondary);
  font-size: 0.85rem;
  line-height: 1.6;
}

.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

.btn {
  height: 32px;
  padding: 0 14px;
  font-size: 0.85rem;
}

.btn.ghost {
  border-color: var(--border-strong);
  color: var(--text-secondary);
}

.btn.ghost:hover {
  background: var(--surface-2);
  color: var(--text);
}

@keyframes confirm-in {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
