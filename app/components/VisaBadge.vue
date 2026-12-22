<script setup lang="ts">
import { VISA_LOOK, visaShort, visaTone } from "../utils/visa-answer"

const props = defineProps<{ destinationCountry: string }>()

const { data: rule } = await useFetch("/api/visa/check", {
  query: { destination: props.destinationCountry },
})

const text = computed(() => (rule.value ? visaShort(rule.value) : null))
const look = computed(() => VISA_LOOK[visaTone(rule.value?.visaStatus ?? "")])
</script>

<template>
  <span
    v-if="text"
    class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-medium"
    :class="look.box"
  >
    <Icon :name="look.icon" class="h-3.5 w-3.5 shrink-0" />
    {{ text }}
  </span>
</template>
