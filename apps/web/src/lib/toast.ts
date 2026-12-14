// One app-wide toast (DS Toast, rendered by App.vue): copy confirmations, "not connected yet" buttons.
import { shallowRef } from 'vue'
import type { ToastTone } from '@/ds/Toast.vue'

export const toastState = shallowRef<{ text: string; tone: ToastTone; id: number } | null>(null)

let timer: ReturnType<typeof setTimeout> | undefined
export function toast(text: string, tone: ToastTone = 'ok') {
  const id = Date.now()
  toastState.value = { text, tone, id }
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (toastState.value?.id === id) toastState.value = null
  }, 4000)
}
