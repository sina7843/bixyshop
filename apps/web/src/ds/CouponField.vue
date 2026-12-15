<script setup lang="ts">
import { useId } from 'vue'
import Button from './Button.vue'
import Icon from './Icon.vue'

// `state` and `message` come from the page (the server validates the code); the field only reports intent.
withDefaults(defineProps<{ state?: 'idle' | 'applied' | 'error'; message?: string }>(), { state: 'idle' })

const value = defineModel<string>('value', { default: '' })
const emit = defineEmits<{ change: [value: string]; apply: [code: string]; remove: [] }>()

const helpId = useId()

function apply() {
  const code = value.value.trim()
  if (code) emit('apply', code)
}
</script>

<template>
  <div :class="['bx-coupon', `bx-coupon--${state}`]">
    <div class="bx-coupon__row">
      <span class="bx-coupon__icon"><Icon name="percent" :size="18" /></span>
      <input
        v-model="value"
        class="bx-coupon__input"
        dir="ltr"
        placeholder="کد تخفیف"
        aria-label="کد تخفیف"
        :readonly="state === 'applied'"
        :aria-invalid="state === 'error' || undefined"
        :aria-describedby="message ? helpId : undefined"
        @input="emit('change', value)"
        @keydown.enter.prevent="state !== 'applied' && apply()"
      />
      <Button v-if="state === 'applied'" size="sm" variant="ghost" icon="x" @click="emit('remove')">حذف</Button>
      <Button v-else size="sm" variant="secondary" @click="apply">اعمال</Button>
    </div>
    <div v-if="message" :id="helpId" :class="['bx-field__help', { 'is-error': state === 'error', 'is-success': state === 'applied' }]">
      <Icon :name="state === 'error' ? 'alert' : 'check-circle'" :size="14" />
      <span>{{ message }}</span>
    </div>
  </div>
</template>
