<script setup lang="ts">
// Gallery content of design-system/components/PanelSidebar/preview.html, rendered with the app's components.
import PanelSidebar, { type PanelSidebarSection } from '@/ds/PanelSidebar.vue'
import { asset } from '@/lib/assets'

const sections: PanelSidebarSection[] = [
  {
    title: 'سفارش‌ها',
    items: [
      { icon: 'layers', label: 'صف مشترک', active: true, badge: 9 },
      { icon: 'receipt', label: 'سفارش‌ها' },
    ],
  },
  {
    title: 'فروشگاه',
    items: [
      { icon: 'grid', label: 'بازی‌ها و خدمات' },
      { icon: 'dollar', label: 'گروه‌های نرخ', locked: true },
      { icon: 'percent', label: 'تخفیف‌ها', locked: true },
    ],
  },
  {
    title: 'مشتریان',
    items: [
      { icon: 'users', label: 'مشتریان' },
      { icon: 'shield', label: 'بررسی احراز', badge: 3 },
    ],
  },
  { title: 'پشتیبانی', items: [{ icon: 'chat', label: 'چت و تیکت', badge: 4 }] },
]
</script>

<template>
  <div class="bx-root pv np" dir="rtl">
    <div style="height: 540px">
      <PanelSidebar
        :logo-src="asset('Logos/bixy-fa-horizontal.svg')"
        :logo-src-dark="asset('Logos/bixy-fa-horizontal-on-dark.svg')"
        title="پنل مدیریت"
        user="سارا"
        role="همکار انجام سفارش"
        :sections="sections"
      />
    </div>
  </div>
</template>
