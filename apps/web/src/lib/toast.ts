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

/** S-09: a button whose API or form is not built yet still answers. `id` (page:action) is listed in docs/stage-notes. */
export function notConnected(id: string) {
  if (import.meta.env.DEV) console.info('[not connected]', id)
  toast('این بخش هنوز به سرور وصل نشده است.', 'info')
}

/** Feedback for the DS copy buttons (KeyValueList, QueueCard emit `copy`). */
export const copied = () => toast('کپی شد')
