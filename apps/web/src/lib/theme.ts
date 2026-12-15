import { ref } from 'vue'

export type Theme = 'light' | 'dark'
/** What the user picked; 'system' follows the device (prefers-color-scheme), live. */
export type ThemeChoice = Theme | 'system'

const KEY = 'bixy-theme'
const root = document.documentElement
const read = (): Theme => (root.dataset.theme === 'dark' ? 'dark' : 'light')
const deviceDark = matchMedia('(prefers-color-scheme: dark)')
const resolve = (c: ThemeChoice): Theme => (c === 'system' ? (deviceDark.matches ? 'dark' : 'light') : c)

/** Current theme. The source of truth is <html data-theme>, so anything that flips the attribute re-themes the app. */
export const theme = ref<Theme>(read())
new MutationObserver(() => (theme.value = read())).observe(root, { attributes: true, attributeFilter: ['data-theme'] })

/** The stored choice (index.html's inline script applies it before first paint); nothing stored = 'system'. */
export function storedThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

export function setTheme(next: ThemeChoice) {
  root.dataset.theme = resolve(next)
  try { localStorage.setItem(KEY, next) } catch { /* private mode: the choice just is not remembered */ }
}

// «مثل دستگاه»: follow the device while it changes (F-10).
deviceDark.addEventListener('change', () => {
  if (storedThemeChoice() === 'system') root.dataset.theme = resolve('system')
})

export const toggleTheme = () => setTheme(theme.value === 'dark' ? 'light' : 'dark')
