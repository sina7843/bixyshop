<script setup lang="ts">
// Gallery content of design-system/components/ChatBubble/preview.html, rendered with the app's components.
import ChatBubble from '@/ds/ChatBubble.vue'
import ChatComposer from '@/ds/ChatComposer.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="chat">
      <ChatBubble from="system">گفت‌وگو درباره سفارش #1042، ردیف ۲</ChatBubble>
      <ChatBubble from="me" time="۱۹:۰۴">سلام، آی‌دی ردیف دوم را اشتباه زدم. امکان اصلاح هست؟</ChatBubble>
      <ChatBubble from="agent" name="پشتیبانی بیکسی‌شاپ" time="۱۹:۰۶">سلام. درخواست اصلاح ثبت شد و به همکار مسئول اطلاع داده می‌شود.</ChatBubble>
      <ChatComposer note="ارسال فایل در تیکت ممکن نیست." />
    </div>
  </div>
</template>
