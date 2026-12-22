<script setup lang="ts">
/** Sits inside the <label> that names it, so the whole row is the target. */
defineOptions({ inheritAttrs: false })
const on = defineModel<boolean>({ required: true })
</script>

<template>
  <input v-bind="$attrs" v-model="on" type="checkbox" role="switch" class="peer sr-only" />
  <span
    aria-hidden="true"
    class="flex h-7 w-12 shrink-0 items-center rounded-full bg-sand-300 p-1 transition-colors after:h-5 after:w-5 after:rounded-full after:bg-stone-50 after:shadow-sm after:transition-transform after:content-[''] peer-checked:bg-cta peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-terra-500 peer-focus-visible:ring-offset-2"
  />
</template>
