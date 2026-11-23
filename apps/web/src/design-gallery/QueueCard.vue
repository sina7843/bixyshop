<script setup lang="ts">
// Gallery content of design-system/components/QueueCard/preview.html, rendered with the app's components.
import QueueCard from '@/ds/QueueCard.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <QueueCard
        order-id="1042"
        :row="2"
        :of="2"
        game="PUBG Mobile"
        service="یوسی"
        pkg="325 یوسی"
        account="5198700112"
        payment="confirmed"
        verification="l1"
        fulfillment="queue"
        ago="۴ دقیقه پیش"
        state="free"
      />
      <QueueCard
        order-id="1042"
        :row="1"
        :of="2"
        game="PUBG Mobile"
        service="یوسی"
        pkg="325 یوسی"
        account="5123456789"
        payment="confirmed"
        verification="l1"
        fulfillment="progress"
        owner="شما"
        ago="۱۲ دقیقه پیش"
        state="mine"
      />
      <QueueCard
        order-id="1040"
        :row="1"
        :of="1"
        game="Free Fire"
        pkg="520 الماس"
        account="884120931"
        payment="confirmed"
        verification="none"
        fulfillment="progress"
        owner="رضا"
        ago="همین الان"
        state="taken"
      />
    </div>
  </div>
</template>
