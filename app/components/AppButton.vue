<script setup lang="ts">
import type { RouteLocationRaw } from "vue-router"
import { buttonClass, type ButtonLook } from "~/utils/button-class"

interface Common {
  look?: ButtonLook
  type?: "button" | "submit"
  to?: RouteLocationRaw
  href?: string
  loading?: boolean
  loadingText?: string
  disabled?: boolean
  block?: boolean
}
type WithText = Common & { icon?: string; label?: undefined }
type IconOnly = Common & { icon: string; label: string }

const props = withDefaults(defineProps<WithText | IconOnly>(), {
  look: "secondary",
  type: "button",
})

const root = ref<{ $el?: unknown } | HTMLElement | null>(null)

const iconOnly = computed(() => Boolean(props.label))
const classes = computed(() =>
  buttonClass(props.look, { iconOnly: iconOnly.value, block: props.block }),
)
const destination = computed(() =>
  props.disabled || props.loading ? undefined : (props.to ?? props.href),
)
const NuxtLink = resolveComponent("NuxtLink")

/** Stays focusable while it works, so focus isn't lost, but a second tap or Enter does nothing. */
function holdWhileLoading(event: Event) {
  if (!props.loading) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

defineExpose({
  focus(options?: FocusOptions) {
    const element = root.value instanceof HTMLElement ? root.value : root.value?.$el
    if (element instanceof HTMLElement) element.focus(options)
  },
})
</script>

<template>
  <component
    :is="NuxtLink"
    v-if="destination"
    ref="root"
    :to="destination"
    :external="Boolean(href)"
    :class="classes"
    :aria-label="label"
    :title="label"
  >
    <Icon v-if="icon" :name="icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
    <slot />
  </component>
  <button
    v-else
    ref="root"
    :type="type"
    :class="classes"
    :disabled="disabled"
    :aria-busy="loading || undefined"
    :aria-disabled="loading || undefined"
    :aria-label="label"
    :title="label"
    @click="holdWhileLoading"
  >
    <template v-if="loading && loadingText">
      <Icon name="lucide:loader-circle" class="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      {{ loadingText }}
    </template>
    <template v-else>
      <span
        v-if="loading"
        class="absolute inset-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <Icon name="lucide:loader-circle" class="h-4 w-4 animate-spin" />
      </span>
      <span class="inline-flex items-center gap-2" :class="{ 'opacity-0': loading }">
        <Icon v-if="icon" :name="icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
        <slot />
      </span>
    </template>
  </button>
</template>
