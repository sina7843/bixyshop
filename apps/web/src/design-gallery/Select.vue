<script setup lang="ts">
// Gallery content of design-system/components/Select/preview.html, rendered with the app's components.
import Select from '@/ds/Select.vue'

const rateGroups = [
  { value: 'g1', label: 'گروه ۱ — دستی', description: 'نرخ را مدیر وارد می‌کند' },
  { value: 'g2', label: 'گروه ۲ — زنده', description: 'به‌روزرسانی خودکار هر ۱۰ دقیقه' },
  { value: 'g3', label: 'گروه ۳ — ویژه همکاران', description: 'هنوز فعال نشده', disabled: true },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2 sel">
      <div class="col">
        <Select label="سرور بازی" placeholder="انتخاب کنید" :options="['آسیا', 'اروپا', 'آمریکا']" />
        <Select
          label="نقش همکار"
          value="support"
          :options="[{ value: 'support', label: 'پشتیبانی' }]"
          disabled
          help="فقط مدیر کل می‌تواند نقش را عوض کند."
        />
      </div>
      <div class="open-demo">
        <Select label="گروه نرخ دلار" value="g2" open :options="rateGroups" help="تغییر گروه، قیمت همه بسته‌های متصل را عوض می‌کند." />
      </div>
    </div>
  </div>
</template>

<style>
.open-demo{padding-bottom:210px}
</style>
