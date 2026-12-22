<script setup lang="ts">
import type { ReviewFinding } from "~/types/review"

const props = defineProps<{ finding: ReviewFinding; canEdit: boolean }>()
const emit = defineEmits<{ fix: [finding: ReviewFinding] }>()

const LOOK = {
  critical: { icon: "lucide:circle-alert", color: "text-red-700", label: "Needs fixing" },
  warning: { icon: "lucide:alert-triangle", color: "text-amber-700", label: "Worth checking" },
  suggestion: { icon: "lucide:lightbulb", color: "text-ocean-700", label: "Idea" },
} as const

const look = computed(() => LOOK[props.finding.severity])
const fix = computed(() => reviewFix(props.finding, props.canEdit))
</script>

<template>
  <li class="flex gap-3 py-4">
    <Icon :name="look.icon" class="mt-0.5 h-5 w-5 shrink-0" :class="look.color" />
    <div class="min-w-0 flex-1">
      <h4 class="text-sm font-semibold text-sand-900">
        <span class="sr-only">{{ look.label }}: </span>{{ finding.title }}
      </h4>
      <p class="mt-1 text-sm text-sand-700">{{ finding.message }}</p>
      <p class="mt-1 text-sm text-sand-600">{{ finding.recommendation }}</p>
      <AppButton v-if="fix" class="mt-2" @click="emit('fix', finding)">
        {{ fix.label }}
      </AppButton>
    </div>
  </li>
</template>
