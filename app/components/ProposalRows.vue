<script setup lang="ts">
import type { ProposalCardRow } from "~/utils/proposal-card"

defineProps<{
  rows: ProposalCardRow[]
  keys: string[]
  chosenKeys: string[]
  pickable: boolean
  disabled: boolean
}>()

const emit = defineEmits<{ toggle: [key: string] }>()
</script>

<template>
  <ul class="flex list-none flex-col p-0 text-sm" :class="!pickable && 'gap-1.5'">
    <li v-for="(row, i) in rows" :key="row.id ?? i">
      <component
        :is="pickable && !row.gone ? 'label' : 'div'"
        class="flex items-start gap-3"
        :class="pickable && ['min-h-11 py-2.5', !row.gone && 'cursor-pointer']"
      >
        <input
          v-if="pickable"
          type="checkbox"
          class="focus-ring mt-0.5 h-5 w-5 shrink-0 accent-(--color-cta)"
          :class="row.gone && 'invisible'"
          :checked="chosenKeys.includes(keys[i]!)"
          :disabled="row.gone || disabled"
          @change="emit('toggle', keys[i]!)"
        />
        <span
          class="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3"
          :class="
            row.gone || (pickable && !chosenKeys.includes(keys[i]!))
              ? 'text-sand-600'
              : 'text-sand-900'
          "
        >
          <span class="min-w-0 break-words" :class="row.gone && 'line-through'">
            {{ row.name }}
          </span>
          <span class="text-sand-600">{{ row.detail }}</span>
        </span>
      </component>
    </li>
  </ul>
</template>
