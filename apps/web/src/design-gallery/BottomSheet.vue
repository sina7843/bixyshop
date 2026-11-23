<script setup lang="ts">
// Gallery content of design-system/components/BottomSheet/preview.html, rendered with the app's components.
// `auto-focus` is off because this is a static render: a focused sheet would draw a focus ring the reference image does not have.
import BottomSheet from '@/ds/BottomSheet.vue'
import Button from '@/ds/Button.vue'
import TextField from '@/ds/TextField.vue'
</script>

<template>
  <div class="bx-root pv np" dir="rtl">
    <div class="bx-scrim" style="align-items: flex-end; padding: 40px 0 0">
      <div style="width: 100%; max-width: 400px">
        <BottomSheet title="اطلاعات اکانت دوم" :auto-focus="false">
          <TextField label="آی‌دی بازی" dir="ltr" placeholder="5123456789" />
          <template #actions>
            <Button variant="primary" block>افزودن به سبد</Button>
            <Button variant="ghost" block>انصراف</Button>
          </template>
        </BottomSheet>
      </div>
    </div>
  </div>
</template>
