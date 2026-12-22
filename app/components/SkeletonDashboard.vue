<template>
  <div role="status" aria-busy="true" class="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
    <span class="sr-only">Loading your trips…</span>
    <div
      v-for="i in 3"
      :key="i"
      class="rounded-2xl border border-sand-200 bg-white p-5 sm:p-6"
      :style="{ animationDelay: `${i * 80}ms` }"
    >
      <Skeleton variant="text" width="55%" height="22px" />
      <Skeleton variant="text" width="40%" height="14px" class="mt-3" />
      <Skeleton variant="block" width="80px" height="24px" rounded="20px" class="mt-4" />
    </div>
  </div>
</template>
