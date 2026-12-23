<script setup lang="ts">
import type { PublicPage } from "#shared/utils/public-site"

const props = defineProps<{ page: PublicPage; heading: string; intro: string }>()

usePublicPageSeo(props.page)
useSchemaOrg([
  defineBreadcrumb({
    itemListElement: [
      { name: "Home", item: "/" },
      { name: props.page.name, item: props.page.path },
    ],
  }),
])

const { pending: signInPending, failed: signInFailed, start: signInWithGoogle } = useGoogleSignIn()
const toast = useToast()
watch(signInFailed, (failed) => {
  if (failed) toast.error("Couldn't open Google. Check your connection and try again.")
})
</script>

<template>
  <div class="bg-sand-50">
    <article class="mx-auto max-w-3xl px-6 pt-10 pb-20 sm:pt-14">
      <nav aria-label="Breadcrumb">
        <ol class="flex flex-wrap items-center gap-2 text-sm text-sand-600">
          <li>
            <NuxtLink to="/" class="focus-ring rounded underline-offset-4 hover:underline">
              Home
            </NuxtLink>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" class="text-sand-800">{{ page.name }}</li>
        </ol>
      </nav>

      <h1
        class="mt-6 font-display text-4xl leading-tight tracking-tight text-balance text-sand-900 sm:text-5xl"
      >
        {{ heading }}
      </h1>
      <p class="mt-5 text-lg leading-relaxed text-sand-700">{{ intro }}</p>

      <div class="mt-12">
        <slot />
      </div>

      <div
        class="mt-16 rounded-2xl border border-sand-200/80 bg-white p-6 text-center shadow-lg shadow-sand-900/5 sm:p-8"
      >
        <h2 class="font-display text-2xl text-sand-900">Start planning your next trip</h2>
        <p class="mx-auto mt-2 max-w-md text-base leading-relaxed text-sand-600">
          Free to use. You sign in with a Google account.
        </p>
        <AppButton
          look="primary"
          class="mt-5"
          :loading="signInPending"
          loading-text="Opening Google…"
          @click="signInWithGoogle"
        >
          Sign in with Google
        </AppButton>
      </div>
    </article>

    <section class="bg-sand-100/50 py-16">
      <div class="mx-auto max-w-3xl px-6">
        <h2 class="font-display text-2xl text-sand-900">Keep reading</h2>
        <PublicGuideCards class="mt-6" :exclude="page.path" />
      </div>
    </section>
  </div>
</template>
