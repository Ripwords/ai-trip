<script setup lang="ts">
defineProps<{ caption: string; columns: readonly string[]; rows: readonly (readonly string[])[] }>()
</script>

<template>
  <div class="mt-6 overflow-hidden rounded-2xl border border-sand-200/80 bg-white">
    <table class="w-full text-left text-sm text-sand-700">
      <caption class="sr-only">
        {{
          caption
        }}
      </caption>
      <thead class="border-b border-sand-200/70 bg-sand-100/70 text-sand-900">
        <tr>
          <th
            v-for="column in columns"
            :key="column"
            scope="col"
            class="px-3 py-3 font-semibold sm:px-5"
          >
            {{ column }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-sand-200/70">
        <tr v-for="row in rows" :key="row[0]">
          <template v-for="(cell, index) in row" :key="index">
            <th
              v-if="index === 0"
              scope="row"
              class="px-3 py-3 align-top font-medium text-sand-900 sm:px-5"
            >
              {{ cell }}
            </th>
            <td v-else class="px-3 py-3 align-top sm:px-5">{{ cell }}</td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>
