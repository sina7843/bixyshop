import { ref } from 'vue'

export type Theme = 'light' | 'dark'

const root = document.documentElement
const read = (): Theme => (root.dataset.theme === 'dark' ? 'dark' : 'light')

/** Current theme. The source of truth is <html data-theme>, so anything that flips the attribute re-themes the app. */
export const theme = ref<Theme>(read())
new MutationObserver(() => (theme.value = read())).observe(root, { attributes: true, attributeFilter: ['data-theme'] })

export function setTheme(next: Theme) {
  root.dataset.theme = next
  try { localStorage.setItem('bixy-theme', next) } catch { /* private mode: the choice just is not remembered */ }
}

export const toggleTheme = () => setTheme(theme.value === 'dark' ? 'light' : 'dark')
