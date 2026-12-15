import { createApp } from 'vue'
// Approved design system, consumed in place (order matters: tokens, fonts, component styles, app base).
import '@design/tokens/tokens.css'
import '@design/tokens/fonts.css'
import '@design/components/bundle.css'
import './styles/base.css'
import './styles/ds-touch.css'
import './styles/ds-states.css'
import favicon from '@design/assets/Logos/favicon.svg'
import App from './App.vue'
import { router } from './router'

const icon = document.createElement('link')
icon.rel = 'icon'
icon.type = 'image/svg+xml'
icon.href = favicon
document.head.append(icon)

createApp(App).use(router).mount('#app')
