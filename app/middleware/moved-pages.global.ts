import { movedPage } from "../utils/moved-pages"

// Runs after `auth.global.ts`, so an old address still asks for a sign-in first.
export default defineNuxtRouteMiddleware((to) => {
  const moved = movedPage(to.path, to.query)
  if (moved) return navigateTo(moved, { replace: true })
})
