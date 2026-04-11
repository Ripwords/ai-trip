# Ionic Capacitor Mobile App Conversion — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the existing Nuxt web app to support native iOS/Android distribution via Capacitor, with selective Ionic component adoption for native-feel interactions, while keeping the SSR web app fully functional.

**Architecture:** Cherry-pick `@ionic/vue` components (modals, action sheets, toasts, refreshers, reorder, infinite scroll) into the existing Nuxt app without replacing routing or layouts. Capacitor wraps the CSR build for native distribution. A `CAPACITOR` env flag toggles SSR on/off. Shared composables abstract platform detection and native plugin access.

**Tech Stack:** Nuxt 4, Vue 3, `@ionic/vue`, `@capacitor/core`, Capacitor plugins (status-bar, splash-screen, keyboard, haptics, share, browser, push-notifications, geolocation, local-notifications), Tailwind CSS, Drizzle ORM (PostgreSQL)

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `capacitor.config.ts` | Capacitor app configuration (appId, webDir, plugins) |
| `app/assets/css/ionic-theme.css` | Map Ionic CSS variables to sand/terra design tokens |
| `app/composables/useCapacitor.ts` | Platform detection (`isNative`, `platform`) |
| `app/composables/useHaptics.ts` | Haptic feedback with web no-op guard |
| `app/composables/useNativeShare.ts` | Native share sheet with clipboard fallback |
| `app/composables/useToast.ts` | Toast notifications via `toastController` |
| `app/composables/useAppNotifications.ts` | Push notification registration + token management |
| `app/composables/useFlightAlerts.ts` | Local notification scheduling for flights |
| `server/db/schema/device-tokens.ts` | Drizzle schema for push notification device tokens |
| `server/api/notifications/register.post.ts` | Endpoint to register/update device tokens |
| `server/lib/push.ts` | Server-side push notification sender (FCM) |

### Modified Files

| File | Change |
|------|--------|
| `nuxt.config.ts` | SSR toggle, Ionic CSS import, Capacitor optimizeDeps |
| `package.json` | New dependencies |
| `app/assets/css/tailwind.css` | Import ionic-theme.css |
| `app/plugins/dark-mode.ts` | Status bar sync on native |
| `app/middleware/auth.global.ts` | Redirect `/` to `/login` on Capacitor |
| `app/layouts/app.vue` | Conditional bottom tab bar on mobile |
| `app/composables/useConfirm.ts` | Rewrite to use `actionSheetController` |
| `app/components/ConfirmDialog.vue` | Replace with ion-action-sheet |
| `app/components/AddActivityModal.vue` | Wrap in ion-modal sheet |
| `app/components/EditActivityModal.vue` | Wrap in ion-modal sheet |
| `app/components/TripPickerModal.vue` | Wrap in ion-modal half-sheet |
| `app/components/CountryDetailPanel.vue` | Use ion-modal sheet on mobile |
| `app/components/TripDetailTabs.vue` | Replace with ion-segment |
| `app/components/TripActivityLog.vue` | Replace pagination with ion-infinite-scroll |
| `app/pages/dashboard.vue` | Add ion-refresher, ion-fab |
| `app/pages/settings.vue` | Replace theme toggle with ion-segment |
| `server/db/schema/index.ts` | Export device-tokens |
| `server/tasks/check-passport-expiry.ts` | Dual-channel: email + push |

---

## Task 1: Install Dependencies & Capacitor Foundation

**Files:**
- Modify: `package.json`
- Create: `capacitor.config.ts`
- Modify: `nuxt.config.ts`
- Modify: `.gitignore`

- [ ] **Step 1: Install Ionic Vue and Capacitor core**

```bash
bun add @ionic/vue @ionic/vue-router @capacitor/core
bun add -D @capacitor/cli
```

- [ ] **Step 2: Install all Capacitor plugins**

```bash
bun add @capacitor/status-bar @capacitor/splash-screen @capacitor/keyboard @capacitor/haptics @capacitor/share @capacitor/browser @capacitor/push-notifications @capacitor/geolocation @capacitor/local-notifications
```

- [ ] **Step 3: Create `capacitor.config.ts`**

```ts
import type { CapacitorConfig } from "@capacitor/cli"

const config: CapacitorConfig = {
  appId: "com.aitrip.app",
  appName: "AI Trip",
  webDir: "dist",
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: "#faf8f5",
      showSpinner: false,
    },
    Keyboard: {
      resize: "body",
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
  server: {
    // In dev, point to the Nuxt dev server for HMR
    ...(process.env.CAPACITOR_DEV_URL ? { url: process.env.CAPACITOR_DEV_URL } : {}),
  },
}

export default config
```

- [ ] **Step 4: Add SSR toggle and Ionic CSS to `nuxt.config.ts`**

In `nuxt.config.ts`, add at the top level of the config object:

```ts
ssr: !process.env.CAPACITOR,
```

Add `"~/assets/css/ionic-theme.css"` to the `css` array (before the tailwind entry):

```ts
css: ["~/assets/css/ionic-theme.css", "~/assets/css/tailwind.css"],
```

Add `@ionic/vue` to `vite.optimizeDeps.include`:

```ts
"@ionic/vue",
"@capacitor/core",
```

- [ ] **Step 5: Update `.gitignore`**

Add these lines:

```
# Capacitor native projects
ios/
android/
```

- [ ] **Step 6: Commit**

```bash
git add package.json bun.lock capacitor.config.ts nuxt.config.ts .gitignore
git commit -m "chore: install Ionic Vue, Capacitor core, and plugins"
```

---

## Task 2: Ionic Theme & Platform Detection Composables

**Files:**
- Create: `app/assets/css/ionic-theme.css`
- Create: `app/composables/useCapacitor.ts`
- Modify: `app/assets/css/tailwind.css`

- [ ] **Step 1: Create `app/assets/css/ionic-theme.css`**

```css
/* Ionic CSS variable mapping to sand/terra design tokens */
/* Import Ionic core CSS — required for ion-* components to render */
@import "@ionic/vue/css/core.css";

/* Optional: Ionic utility styles for padding, text alignment, etc. */
@import "@ionic/vue/css/normalize.css";
@import "@ionic/vue/css/structure.css";

/* Force iOS mode globally */
:root {
  --ion-mode: ios;
}

/* Map Ionic variables to sand/terra tokens */
:root {
  --ion-background-color: #faf8f5;
  --ion-background-color-rgb: 250, 248, 245;
  --ion-text-color: #3d3328;
  --ion-text-color-rgb: 61, 51, 40;

  --ion-toolbar-background: #faf8f5;
  --ion-tab-bar-background: #faf8f5;
  --ion-item-background: transparent;
  --ion-card-background: #f3efe8;

  --ion-color-primary: #e85d3a;
  --ion-color-primary-rgb: 232, 93, 58;
  --ion-color-primary-contrast: #ffffff;
  --ion-color-primary-contrast-rgb: 255, 255, 255;
  --ion-color-primary-shade: #d44425;
  --ion-color-primary-tint: #f07b5a;

  --ion-color-danger: #dc2626;
  --ion-color-danger-rgb: 220, 38, 38;
  --ion-color-danger-contrast: #ffffff;
  --ion-color-danger-contrast-rgb: 255, 255, 255;
  --ion-color-danger-shade: #b91c1c;
  --ion-color-danger-tint: #ef4444;

  --ion-font-family: "DM Sans", system-ui, sans-serif;

  /* Prevent Ionic from overriding body background */
  --ion-backdrop-color: #000000;
  --ion-backdrop-opacity: 0.4;
  --ion-overlay-background-color: #faf8f5;
}

.dark {
  --ion-background-color: #1a1714;
  --ion-background-color-rgb: 26, 23, 20;
  --ion-text-color: #f3efe8;
  --ion-text-color-rgb: 243, 239, 232;

  --ion-toolbar-background: #1a1714;
  --ion-tab-bar-background: #1a1714;
  --ion-card-background: #23201b;

  --ion-overlay-background-color: #1a1714;
}
```

- [ ] **Step 2: Create `app/composables/useCapacitor.ts`**

```ts
import { Capacitor } from "@capacitor/core"

export function useCapacitor() {
  const isNative = Capacitor.isNativePlatform()
  const platform = Capacitor.getPlatform() as "ios" | "android" | "web"
  return { isNative, platform }
}
```

- [ ] **Step 3: Commit**

```bash
git add app/assets/css/ionic-theme.css app/composables/useCapacitor.ts
git commit -m "feat: add Ionic theme mapping and platform detection composable"
```

---

## Task 3: Haptics, Share, and Toast Composables

**Files:**
- Create: `app/composables/useHaptics.ts`
- Create: `app/composables/useNativeShare.ts`
- Create: `app/composables/useToast.ts`

- [ ] **Step 1: Create `app/composables/useHaptics.ts`**

```ts
import { Capacitor } from "@capacitor/core"
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics"

export function useHaptics() {
  const isNative = Capacitor.isNativePlatform()

  async function impact(style: "light" | "medium" | "heavy" = "light") {
    if (!isNative) return
    const map = { light: ImpactStyle.Light, medium: ImpactStyle.Medium, heavy: ImpactStyle.Heavy }
    await Haptics.impact({ style: map[style] })
  }

  async function notification(type: "success" | "warning" | "error" = "success") {
    if (!isNative) return
    const map = {
      success: NotificationType.Success,
      warning: NotificationType.Warning,
      error: NotificationType.Error,
    }
    await Haptics.notification({ type: map[type] })
  }

  async function selectionChanged() {
    if (!isNative) return
    await Haptics.selectionChanged()
  }

  return { impact, notification, selectionChanged }
}
```

- [ ] **Step 2: Create `app/composables/useNativeShare.ts`**

```ts
import { Capacitor } from "@capacitor/core"
import { Share } from "@capacitor/share"

export function useNativeShare() {
  async function share(opts: { title: string; text?: string; url: string }) {
    if (Capacitor.isNativePlatform()) {
      await Share.share({
        title: opts.title,
        text: opts.text,
        url: opts.url,
        dialogTitle: opts.title,
      })
    } else {
      // Web fallback: copy to clipboard
      await navigator.clipboard.writeText(opts.url)
    }
  }

  return { share }
}
```

- [ ] **Step 3: Create `app/composables/useToast.ts`**

```ts
import { toastController } from "@ionic/vue"

export function useToast() {
  async function showToast(
    message: string,
    opts: {
      color?: "success" | "danger" | "warning" | "primary"
      duration?: number
      position?: "top" | "bottom" | "middle"
    } = {},
  ) {
    const toast = await toastController.create({
      message,
      duration: opts.duration ?? 2000,
      position: opts.position ?? "bottom",
      color: opts.color ?? "primary",
      cssClass: "ai-trip-toast",
    })
    await toast.present()
  }

  async function success(message: string) {
    await showToast(message, { color: "success" })
  }

  async function error(message: string) {
    await showToast(message, { color: "danger", duration: 3000 })
  }

  async function warning(message: string) {
    await showToast(message, { color: "warning" })
  }

  return { showToast, success, error, warning }
}
```

- [ ] **Step 4: Commit**

```bash
git add app/composables/useHaptics.ts app/composables/useNativeShare.ts app/composables/useToast.ts
git commit -m "feat: add haptics, native share, and toast composables"
```

---

## Task 4: Rewrite ConfirmDialog to Use ion-action-sheet

**Files:**
- Modify: `app/composables/useConfirm.ts`
- Modify: `app/components/ConfirmDialog.vue`

- [ ] **Step 1: Rewrite `app/composables/useConfirm.ts`**

Replace the entire file with:

```ts
import { actionSheetController } from "@ionic/vue"

export function useConfirm() {
  async function confirm(opts: {
    title: string
    message: string
    confirmText?: string
    cancelText?: string
    destructive?: boolean
  }): Promise<boolean> {
    const actionSheet = await actionSheetController.create({
      header: opts.title,
      subHeader: opts.message,
      buttons: [
        {
          text: opts.confirmText || "Confirm",
          role: opts.destructive ? "destructive" : undefined,
          handler: () => true,
        },
        {
          text: opts.cancelText || "Cancel",
          role: "cancel",
        },
      ],
    })

    await actionSheet.present()
    const { role } = await actionSheet.onDidDismiss()
    return role !== "cancel" && role !== "backdrop"
  }

  return { confirm }
}
```

- [ ] **Step 2: Simplify `app/components/ConfirmDialog.vue`**

The action sheet is now imperative (no template needed). Replace the entire file with an empty component that exists only for backward compatibility if it's mounted anywhere:

```vue
<template>
  <!-- Confirm dialogs now use ion-action-sheet imperatively via useConfirm() -->
</template>
```

Note: Check all layouts/pages that mount `<ConfirmDialog />` — those can be removed since the action sheet is controller-based. The component is mounted in `app/layouts/app.vue` and possibly `app/layouts/default.vue`. Remove the `<ConfirmDialog />` tag from those layouts.

- [ ] **Step 3: Remove ConfirmDialog from layouts**

In `app/layouts/app.vue`, remove the `<ConfirmDialog />` component if present (search for it in the template).

In `app/layouts/default.vue`, do the same.

- [ ] **Step 4: Verify confirm still works**

Run the dev server and test deleting a trip from the dashboard. The action sheet should slide up from the bottom with "Delete" (destructive red) and "Cancel" options.

```bash
bun run dev
```

- [ ] **Step 5: Commit**

```bash
git add app/composables/useConfirm.ts app/components/ConfirmDialog.vue app/layouts/app.vue app/layouts/default.vue
git commit -m "refactor: replace ConfirmDialog with ion-action-sheet"
```

---

## Task 5: Convert AddActivityModal to ion-modal Sheet

**Files:**
- Modify: `app/components/AddActivityModal.vue`

- [ ] **Step 1: Wrap the modal in ion-modal**

Replace the `<Teleport to="body">` wrapper with `<ion-modal>`. The content stays the same — only the shell changes.

Replace the entire `<template>` section:

```vue
<template>
  <ion-modal
    :is-open="open"
    :initial-breakpoint="0.75"
    :breakpoints="[0, 0.75, 1]"
    @did-dismiss="emit('close')"
  >
    <div class="rounded-t-2xl bg-white p-6">
      <h2 class="text-lg font-display text-sand-900">Add Activity to Day {{ dayNumber }}</h2>

      <!-- Mode toggle -->
      <div class="mt-4 flex rounded-lg border border-sand-200 p-0.5">
        <button
          class="flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition"
          :class="
            mode === 'search' ? 'bg-terra-500 text-white' : 'text-sand-600 hover:text-sand-900'
          "
          @click="mode = 'search'"
        >
          Search place
        </button>
        <button
          class="flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition"
          :class="
            mode === 'manual' ? 'bg-terra-500 text-white' : 'text-sand-600 hover:text-sand-900'
          "
          @click="mode = 'manual'"
        >
          Manual entry
        </button>
      </div>

      <!-- Search mode -->
      <div v-if="mode === 'search'" class="mt-4 space-y-4">
        <PlaceSearchInput placeholder="Search for a place..." @select="handlePlaceSelect" />

        <div v-if="selectedPlace" class="rounded-lg border border-terra-200 bg-terra-50 p-3">
          <p class="text-sm font-medium text-sand-900">{{ selectedPlace.name }}</p>
          <p v-if="selectedPlace.formattedAddress" class="mt-0.5 text-xs text-sand-500">
            {{ selectedPlace.formattedAddress }}
          </p>
          <div
            v-if="selectedPlace.rating"
            class="mt-1 flex items-center gap-1 text-xs text-sand-500"
          >
            <Icon name="lucide:star" class="h-3 w-3 text-terra-400" />
            {{ selectedPlace.rating }}
          </div>
        </div>

        <div class="flex justify-end gap-3 pt-2">
          <button
            type="button"
            class="rounded-lg border border-sand-300 px-4 py-2 text-sm font-medium text-sand-700 hover:bg-sand-50"
            @click="emit('close')"
          >
            Cancel
          </button>
          <button
            type="button"
            :disabled="!selectedPlace || submitting"
            class="rounded-lg bg-terra-500 px-4 py-2 text-sm font-medium text-white hover:bg-terra-600 disabled:opacity-50"
            @click="handleSearchSubmit"
          >
            Add
          </button>
        </div>
      </div>

      <!-- Manual mode -->
      <form v-else class="mt-4 space-y-4" @submit.prevent="handleManualSubmit">
        <div>
          <label class="block text-sm font-medium text-sand-700">Name</label>
          <input
            v-model="name"
            type="text"
            required
            class="mt-1 block w-full rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-sand-700">Type</label>
          <select
            v-model="type"
            class="mt-1 block w-full rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
          >
            <option v-for="t in activityTypes" :key="t" :value="t">
              {{ t }}
            </option>
          </select>
        </div>

        <div>
          <label class="block text-sm font-medium text-sand-700">Description</label>
          <textarea
            v-model="description"
            rows="3"
            class="mt-1 block w-full rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus"
          />
        </div>

        <div class="flex justify-end gap-3 pt-2">
          <button
            type="button"
            class="rounded-lg border border-sand-300 px-4 py-2 text-sm font-medium text-sand-700 hover:bg-sand-50"
            @click="emit('close')"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="submitting"
            class="rounded-lg bg-terra-500 px-4 py-2 text-sm font-medium text-white hover:bg-terra-600 disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </form>
    </div>
  </ion-modal>
</template>
```

Add the import at the top of `<script setup>`:

```ts
import { IonModal } from "@ionic/vue"
```

- [ ] **Step 2: Commit**

```bash
git add app/components/AddActivityModal.vue
git commit -m "refactor: convert AddActivityModal to ion-modal sheet"
```

---

## Task 6: Convert EditActivityModal to ion-modal Sheet

**Files:**
- Modify: `app/components/EditActivityModal.vue`

- [ ] **Step 1: Wrap in ion-modal**

Add the import at the top of `<script setup>`:

```ts
import { IonModal } from "@ionic/vue"
```

Replace the `<template>` section. Change the outer `<Teleport to="body">` + `<div v-if="open">` wrapper to:

```vue
<template>
  <ion-modal
    :is-open="open"
    :initial-breakpoint="0.75"
    :breakpoints="[0, 0.75, 1]"
    @did-dismiss="emit('close')"
  >
    <div class="rounded-t-2xl bg-white p-6 overflow-y-auto" style="max-height: 90vh">
      <!-- Keep all existing content from the current template (h2, photos strip, form, etc.) -->
      <!-- Just remove the outer Teleport, backdrop div, and centering wrapper -->
```

The inner content (heading, photos strip, form fields, buttons) stays exactly as-is. Only the shell wrapping changes from Teleport+fixed+centered to `ion-modal` with breakpoints.

- [ ] **Step 2: Commit**

```bash
git add app/components/EditActivityModal.vue
git commit -m "refactor: convert EditActivityModal to ion-modal sheet"
```

---

## Task 7: Convert TripPickerModal to ion-modal Half-Sheet

**Files:**
- Modify: `app/components/TripPickerModal.vue`

- [ ] **Step 1: Replace Teleport wrapper with ion-modal**

Add the import:

```ts
import { IonModal } from "@ionic/vue"
```

Replace the `<template>`:

```vue
<template>
  <ion-modal
    :is-open="open"
    :initial-breakpoint="0.5"
    :breakpoints="[0, 0.5, 0.75]"
    @did-dismiss="close"
  >
    <div class="rounded-t-2xl bg-white">
      <!-- Header -->
      <div class="flex items-center justify-between border-b border-sand-200 px-5 py-4">
        <h3 class="font-display text-base text-sand-900">Link to trip</h3>
        <button class="rounded-lg p-1.5 text-sand-400 hover:bg-sand-100" @click="close">
          <Icon name="lucide:x" class="h-4 w-4" />
        </button>
      </div>

      <!-- Search -->
      <div class="px-5 pt-4">
        <input
          ref="searchInput"
          v-model="search"
          type="text"
          placeholder="Search trips..."
          class="w-full rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-sand-900 placeholder:text-sand-400 focus:border-terra-400 focus:outline-none"
        />
      </div>

      <!-- Trip list -->
      <div class="max-h-64 overflow-y-auto px-2 py-3">
        <button
          v-for="trip in filtered"
          :key="trip.id"
          class="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left transition hover:bg-sand-50"
          @click="selectTrip(trip.id)"
        >
          <div>
            <p class="text-sm font-medium text-sand-900">{{ trip.destination }}</p>
            <p class="text-xs text-sand-500">
              {{ formatDateRange(trip.startDate, trip.endDate) }}
            </p>
          </div>
          <Icon name="lucide:chevron-right" class="h-4 w-4 text-sand-400" />
        </button>
        <p v-if="filtered.length === 0" class="px-3 py-6 text-center text-sm text-sand-400">
          {{ search ? "No trips match your search" : "No trips yet" }}
        </p>
      </div>
    </div>
  </ion-modal>
</template>
```

- [ ] **Step 2: Commit**

```bash
git add app/components/TripPickerModal.vue
git commit -m "refactor: convert TripPickerModal to ion-modal half-sheet"
```

---

## Task 8: Convert CountryDetailPanel to ion-modal on Mobile

**Files:**
- Modify: `app/components/CountryDetailPanel.vue`

- [ ] **Step 1: Replace the mobile bottom sheet with ion-modal**

Add the import:

```ts
import { IonModal } from "@ionic/vue"
```

Keep the desktop sidebar (the `sm:flex` panel) exactly as-is. Replace only the mobile bottom sheet section (the `sm:hidden` fixed bottom div and its backdrop) with an `ion-modal`:

Replace the mobile bottom sheet transition block (starting at `<!-- Mobile: bottom sheet -->`) and the mobile backdrop transition block with:

```vue
  <!-- Mobile: ion-modal bottom sheet -->
  <ion-modal
    :is-open="!!country"
    :initial-breakpoint="0.45"
    :breakpoints="[0, 0.45, 0.75]"
    css-class="sm:hidden"
    @did-dismiss="emit('close')"
  >
    <div class="rounded-t-2xl bg-white px-5 pb-5 pt-3">
      <!-- Header -->
      <div class="flex items-center justify-between pb-3">
        <div>
          <h2 class="font-display text-lg text-sand-900">
            {{ country?.name }}
          </h2>
          <p class="text-sm text-sand-500">{{ country?.region }} &middot; {{ country?.alpha2 }}</p>
        </div>
        <button
          class="rounded-lg p-2 text-sand-400 transition hover:bg-sand-100 hover:text-sand-700"
          @click="emit('close')"
        >
          <Icon name="lucide:x" class="h-5 w-5" />
        </button>
      </div>

      <!-- Body -->
      <div class="space-y-2.5">
        <p class="text-xs font-medium uppercase tracking-wider text-sand-400">Mark as</p>

        <div class="grid grid-cols-3 gap-2">
          <button
            class="flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition"
            :class="
              visitType === 'visited'
                ? 'border-terra-300 bg-terra-50 text-terra-700'
                : 'border-sand-200 text-sand-600 hover:bg-sand-50'
            "
            :disabled="loading"
            @click="handleSetType('visited')"
          >
            <Icon
              :name="visitType === 'visited' ? 'lucide:check-circle-2' : 'lucide:circle'"
              class="h-5 w-5"
            />
            <span class="text-xs font-medium">Visited</span>
          </button>

          <button
            class="flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition"
            :class="
              visitType === 'layover'
                ? 'border-ocean-300 bg-ocean-50 text-ocean-700'
                : 'border-sand-200 text-sand-600 hover:bg-sand-50'
            "
            :disabled="loading"
            @click="handleSetType('layover')"
          >
            <Icon
              :name="visitType === 'layover' ? 'lucide:check-circle-2' : 'lucide:circle'"
              class="h-5 w-5"
            />
            <span class="text-xs font-medium">Layover</span>
          </button>

          <button
            class="flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition"
            :class="
              visitType === 'want_to_visit'
                ? 'border-purple-300 bg-purple-50 text-purple-700'
                : 'border-sand-200 text-sand-600 hover:bg-sand-50'
            "
            :disabled="loading"
            @click="handleSetType('want_to_visit')"
          >
            <Icon
              :name="visitType === 'want_to_visit' ? 'lucide:check-circle-2' : 'lucide:circle'"
              class="h-5 w-5"
            />
            <span class="text-xs font-medium">Wishlist</span>
          </button>
        </div>

        <!-- Visa section -->
        <VisaBadge
          :destination-country="country?.alpha2 ?? ''"
          :visa-status="visaStatus?.visaStatus"
          :max-stay-days="visaStatus?.maxStayDays"
        />
        <button
          class="flex w-full items-center justify-center gap-2 rounded-xl border border-sand-200 px-4 py-3 text-sm font-medium text-sand-700 transition hover:bg-sand-50"
          @click="country && emit('checkVisa', country)"
        >
          <Icon name="lucide:sparkles" class="h-4 w-4 text-ocean-500" />
          Get visa details
        </button>
      </div>
    </div>
  </ion-modal>
```

Remove the old mobile backdrop `<Transition>` block entirely (the one with `sm:hidden` and `bg-black/20`).

- [ ] **Step 2: Commit**

```bash
git add app/components/CountryDetailPanel.vue
git commit -m "refactor: use ion-modal for CountryDetailPanel mobile sheet"
```

---

## Task 9: Replace TripDetailTabs with ion-segment

**Files:**
- Modify: `app/components/TripDetailTabs.vue`

- [ ] **Step 1: Replace template with ion-segment**

Add imports:

```ts
import { IonSegment, IonSegmentButton, IonLabel } from "@ionic/vue"
```

Replace the entire `<template>`:

```vue
<template>
  <ion-segment
    :value="modelValue"
    scrollable
    mode="ios"
    @ion-change="(e: CustomEvent) => emit('update:modelValue', e.detail.value as string)"
  >
    <ion-segment-button v-for="tab in tabs" :key="tab.value" :value="tab.value">
      <Icon :name="tab.icon" class="h-4 w-4" />
      <ion-label>{{ tab.label }}</ion-label>
    </ion-segment-button>
  </ion-segment>
</template>
```

- [ ] **Step 2: Commit**

```bash
git add app/components/TripDetailTabs.vue
git commit -m "refactor: replace TripDetailTabs with ion-segment"
```

---

## Task 10: Replace TripActivityLog Pagination with ion-infinite-scroll

**Files:**
- Modify: `app/components/TripActivityLog.vue`

- [ ] **Step 1: Modify the script to support infinite scroll**

Add imports:

```ts
import { IonInfiniteScroll, IonInfiniteScrollContent } from "@ionic/vue"
```

Change the data model from page-based to accumulative. Replace the script logic:

- Change `logs` from a computed that reads current page to one that accumulates:

```ts
const allLogs = ref<LogEntry[]>([])
const page = ref(1)
const limit = 10
const hasMore = ref(true)

const { data, refresh } = await useFetch<LogResponse>(
  () => `/api/trips/${props.tripId}/logs?page=${page.value}&limit=${limit}`,
)

// Initialize with first page
watch(
  data,
  (newData) => {
    if (!newData) return
    if (page.value === 1) {
      allLogs.value = newData.logs
    } else {
      allLogs.value.push(...newData.logs)
    }
    hasMore.value = page.value < newData.totalPages
  },
  { immediate: true },
)

async function loadMore(ev: CustomEvent) {
  if (!hasMore.value) return
  page.value++
  await refresh()
  ;(ev.target as HTMLIonInfiniteScrollElement).complete()
}

// Expose refresh that resets to page 1
defineExpose({
  refresh: async () => {
    page.value = 1
    await refresh()
  },
})
```

- [ ] **Step 2: Replace pagination template with infinite scroll**

Replace the entire pagination section (the `v-if="totalPages > 1"` div with chevron buttons) with:

```vue
    <ion-infinite-scroll :disabled="!hasMore" @ion-infinite="loadMore">
      <ion-infinite-scroll-content loading-text="Loading more..." />
    </ion-infinite-scroll>
```

Change the `v-for="log in logs"` to `v-for="log in allLogs"`.

Remove the `total` display in the header since we're now showing a growing list. Replace `total` with `allLogs.length`:

```vue
<span v-if="allLogs.length > 0" class="text-xs text-sand-400">{{ allLogs.length }} events</span>
```

Also change `v-if="logs.length"` to `v-if="allLogs.length"` and the `v-else` empty state stays.

- [ ] **Step 3: Commit**

```bash
git add app/components/TripActivityLog.vue
git commit -m "refactor: replace activity log pagination with ion-infinite-scroll"
```

---

## Task 11: Add ion-refresher to Dashboard and Flights

**Files:**
- Modify: `app/pages/dashboard.vue`
- Modify: `app/pages/flights.vue`

- [ ] **Step 1: Add pull-to-refresh to dashboard**

Add imports at top of `<script setup>` in `app/pages/dashboard.vue`:

```ts
import { IonRefresher, IonRefresherContent } from "@ionic/vue"
```

Add a refresh handler:

```ts
async function handleRefresh(ev: CustomEvent) {
  await Promise.all([refresh(), refreshStats(), refreshFlights()])
  ;(ev.target as HTMLIonRefresherElement).complete()
}
```

Note: The existing `refresh` comes from `useFetch` for trips. You'll need to capture the refresh functions from the other `useFetch` calls too. Rename them:

```ts
const { data: trips, status, refresh: refreshTrips } = await useFetch("/api/trips")
const { data: stats, refresh: refreshStats } = await useFetch("/api/stats")
const { data: upcomingFlights, refresh: refreshFlights } = await useFetch("/api/flights")
```

Update `handleDelete` to use `refreshTrips` instead of `refresh`.

Update `handleRefresh`:

```ts
async function handleRefresh(ev: CustomEvent) {
  await Promise.all([refreshTrips(), refreshStats(), refreshFlights()])
  ;(ev.target as HTMLIonRefresherElement).complete()
}
```

Add at the very top of the template (as the first child inside the root div):

```vue
<ion-refresher slot="fixed" @ion-refresh="handleRefresh">
  <ion-refresher-content />
</ion-refresher>
```

- [ ] **Step 2: Add pull-to-refresh to flights page**

Read `app/pages/flights.vue` to find the existing data fetching pattern, then add the same `IonRefresher` pattern. Add imports and a `handleRefresh` function that calls the page's refresh function, then add `<ion-refresher>` at the top of the template.

- [ ] **Step 3: Commit**

```bash
git add app/pages/dashboard.vue app/pages/flights.vue
git commit -m "feat: add pull-to-refresh to dashboard and flights pages"
```

---

## Task 12: Add ion-fab for New Trip on Mobile Dashboard

**Files:**
- Modify: `app/pages/dashboard.vue`

- [ ] **Step 1: Add floating action button**

Add imports:

```ts
import { IonFab, IonFabButton } from "@ionic/vue"
```

Find the existing "+ New Trip" button in the dashboard template. Wrap it with a visibility class so it hides on mobile, then add a FAB for mobile:

Keep the existing button but add `class="hidden sm:flex"` (or similar) to hide it on mobile.

Add at the bottom of the template (before the closing root div):

```vue
<!-- Mobile FAB -->
<ion-fab vertical="bottom" horizontal="end" slot="fixed" class="sm:hidden">
  <ion-fab-button router-link="/trips/new" color="primary">
    <Icon name="lucide:plus" class="h-6 w-6" />
  </ion-fab-button>
</ion-fab>
```

- [ ] **Step 2: Commit**

```bash
git add app/pages/dashboard.vue
git commit -m "feat: add floating action button for new trip on mobile"
```

---

## Task 13: Replace Settings Theme Toggle with ion-segment

**Files:**
- Modify: `app/pages/settings.vue`

- [ ] **Step 1: Replace theme buttons with ion-segment**

Add imports:

```ts
import { IonSegment, IonSegmentButton, IonLabel } from "@ionic/vue"
```

Replace the theme toggle section (the `<div class="mt-4 flex gap-2">` with three buttons) with:

```vue
<ion-segment
  :value="mode"
  mode="ios"
  @ion-change="(e: CustomEvent) => setMode(e.detail.value as 'light' | 'dark' | 'system')"
>
  <ion-segment-button value="light">
    <Icon name="lucide:sun" class="h-4 w-4" />
    <ion-label>Light</ion-label>
  </ion-segment-button>
  <ion-segment-button value="dark">
    <Icon name="lucide:moon" class="h-4 w-4" />
    <ion-label>Dark</ion-label>
  </ion-segment-button>
  <ion-segment-button value="system">
    <Icon name="lucide:monitor" class="h-4 w-4" />
    <ion-label>System</ion-label>
  </ion-segment-button>
</ion-segment>
```

Remove the now-unused `modeLabels` and `modeIcons` objects from the script.

- [ ] **Step 2: Commit**

```bash
git add app/pages/settings.vue
git commit -m "refactor: replace theme toggle with ion-segment"
```

---

## Task 14: Status Bar Sync & Auth Middleware Redirect

**Files:**
- Modify: `app/plugins/dark-mode.ts`
- Modify: `app/middleware/auth.global.ts`

- [ ] **Step 1: Add status bar sync in `app/plugins/dark-mode.ts`**

Add platform-aware status bar control. After the existing `useHead` call, add:

```ts
  // Sync native status bar with dark mode
  if (import.meta.client) {
    import("@capacitor/core").then(({ Capacitor }) => {
      if (!Capacitor.isNativePlatform()) return
      import("@capacitor/status-bar").then(({ StatusBar, Style }) => {
        watch(isDark, (dark) => {
          StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light })
          StatusBar.setBackgroundColor({ color: dark ? "#1a1714" : "#faf8f5" })
        }, { immediate: true })
      })
    })
  }
```

Using dynamic imports so the Capacitor plugins don't break SSR or bloat the web bundle.

- [ ] **Step 2: Add Capacitor redirect in `app/middleware/auth.global.ts`**

At the top of the middleware function, before the existing logic, add a redirect for Capacitor users hitting the landing page:

```ts
  // On native app, skip landing page — go straight to login
  if (import.meta.client && to.path === "/") {
    try {
      const { Capacitor } = await import("@capacitor/core")
      if (Capacitor.isNativePlatform()) {
        // Let the existing auth check below handle redirect to dashboard if already logged in
        return navigateTo("/login")
      }
    } catch {
      // Not in Capacitor context — continue normally
    }
  }
```

Add this right after the `if (!needsAuth && !guestOnly) return` check, but before the session fetch. Actually, since the landing page `/` is in `GUEST_ONLY_ROUTES`, the existing logic will already redirect authenticated users to `/dashboard`. We just need to handle the case where an unauthenticated Capacitor user hits `/` — they should go to `/login` instead of seeing the marketing page.

Insert the Capacitor check at the very start of the middleware, before any other logic:

```ts
export default defineNuxtRouteMiddleware(async (to) => {
  // On native app, skip landing page — go straight to login or dashboard
  if (import.meta.client && to.path === "/") {
    try {
      const { Capacitor } = await import("@capacitor/core")
      if (Capacitor.isNativePlatform()) {
        return navigateTo("/login")
      }
    } catch {
      // Not in Capacitor context
    }
  }

  // ... rest of existing middleware unchanged
```

- [ ] **Step 3: Commit**

```bash
git add app/plugins/dark-mode.ts app/middleware/auth.global.ts
git commit -m "feat: sync native status bar with theme and redirect root on Capacitor"
```

---

## Task 15: Conditional Bottom Tab Bar on Mobile

**Files:**
- Modify: `app/layouts/app.vue`

- [ ] **Step 1: Add bottom tab bar for native/mobile**

Add imports:

```ts
import { IonTabBar, IonTabButton, IonLabel } from "@ionic/vue"
```

Add the `useCapacitor` composable:

```ts
const { isNative } = useCapacitor()
```

After the closing `</main>` tag, before the closing root `</div>`, add a bottom tab bar that shows on mobile:

```vue
    <!-- Bottom tab bar (mobile) -->
    <nav
      v-if="isNative"
      class="fixed inset-x-0 bottom-0 z-40 border-t border-sand-200 bg-white/90 backdrop-blur-lg safe-area-pb"
    >
      <div class="flex items-center justify-around py-1">
        <NuxtLink
          to="/dashboard"
          class="flex flex-col items-center gap-0.5 px-4 py-2 text-sand-400"
          active-class="text-terra-500"
        >
          <Icon name="lucide:layout-dashboard" class="h-5 w-5" />
          <span class="text-[10px] font-medium">Home</span>
        </NuxtLink>
        <NuxtLink
          to="/explore"
          class="flex flex-col items-center gap-0.5 px-4 py-2 text-sand-400"
          active-class="text-terra-500"
        >
          <Icon name="lucide:globe" class="h-5 w-5" />
          <span class="text-[10px] font-medium">Explore</span>
        </NuxtLink>
        <NuxtLink
          to="/flights"
          class="flex flex-col items-center gap-0.5 px-4 py-2 text-sand-400"
          active-class="text-terra-500"
        >
          <Icon name="lucide:plane" class="h-5 w-5" />
          <span class="text-[10px] font-medium">Flights</span>
        </NuxtLink>
        <NuxtLink
          to="/settings"
          class="flex flex-col items-center gap-0.5 px-4 py-2 text-sand-400"
          active-class="text-terra-500"
        >
          <Icon name="lucide:settings" class="h-5 w-5" />
          <span class="text-[10px] font-medium">Settings</span>
        </NuxtLink>
      </div>
    </nav>

    <!-- Bottom padding when tab bar is visible -->
    <div v-if="isNative" class="h-20" />
```

Add a utility class for safe area padding in `app/assets/css/ionic-theme.css`:

```css
.safe-area-pb {
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
```

On native, hide the Explore/Flights links from the top header since they're now in the bottom tab bar. Wrap the `<NuxtLink to="/explore">` and `<NuxtLink to="/flights">` in the header with `v-if="!isNative"`.

- [ ] **Step 2: Commit**

```bash
git add app/layouts/app.vue app/assets/css/ionic-theme.css
git commit -m "feat: add conditional bottom tab bar for native app"
```

---

## Task 16: Device Tokens Schema & Push Notification Server

**Files:**
- Create: `server/db/schema/device-tokens.ts`
- Modify: `server/db/schema/index.ts`
- Create: `server/api/notifications/register.post.ts`
- Create: `server/lib/push.ts`

- [ ] **Step 1: Create `server/db/schema/device-tokens.ts`**

```ts
import { pgTable, text, timestamp, uuid, uniqueIndex } from "drizzle-orm/pg-core"
import { relations } from "drizzle-orm"
import { user } from "./auth-schema"

export const deviceTokens = pgTable(
  "device_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    platform: text("platform").notNull(), // "ios" | "android"
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("idx_device_tokens_token").on(table.token)],
)

export const deviceTokensRelations = relations(deviceTokens, ({ one }) => ({
  user: one(user, { fields: [deviceTokens.userId], references: [user.id] }),
}))
```

- [ ] **Step 2: Export from `server/db/schema/index.ts`**

Add at the end:

```ts
export * from "./device-tokens"
```

- [ ] **Step 3: Create `server/lib/push.ts`**

```ts
import { eq } from "drizzle-orm"
import { deviceTokens } from "../db/schema"

export async function sendPushNotification(
  userId: string,
  notification: { title: string; body: string; data?: Record<string, string> },
) {
  const db = useDrizzle()
  const tokens = await db
    .select({ token: deviceTokens.token, platform: deviceTokens.platform })
    .from(deviceTokens)
    .where(eq(deviceTokens.userId, userId))

  if (tokens.length === 0) return

  const fcmKey = process.env.FCM_SERVER_KEY
  if (!fcmKey) {
    console.warn("FCM_SERVER_KEY not set — skipping push notification")
    return
  }

  // Send via FCM HTTP v1 API
  for (const { token } of tokens) {
    try {
      await $fetch("https://fcm.googleapis.com/fcm/send", {
        method: "POST",
        headers: {
          Authorization: `key=${fcmKey}`,
          "Content-Type": "application/json",
        },
        body: {
          to: token,
          notification: {
            title: notification.title,
            body: notification.body,
          },
          data: notification.data ?? {},
        },
      })
    } catch (error) {
      console.error(`Failed to send push to token ${token.slice(0, 10)}...`, error)
      // If token is invalid, remove it
      if ((error as { status?: number }).status === 404) {
        await db.delete(deviceTokens).where(eq(deviceTokens.token, token))
      }
    }
  }
}
```

- [ ] **Step 4: Create `server/api/notifications/register.post.ts`**

```ts
import { eq, and } from "drizzle-orm"
import { deviceTokens } from "../../db/schema"
import { z } from "zod"

const bodySchema = z.object({
  token: z.string().min(1),
  platform: z.enum(["ios", "android"]),
})

export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)
  const body = await readValidatedBody(event, bodySchema.parse)

  const db = useDrizzle()

  // Upsert: update if token exists, insert if new
  const existing = await db
    .select({ id: deviceTokens.id })
    .from(deviceTokens)
    .where(eq(deviceTokens.token, body.token))
    .limit(1)

  if (existing.length > 0) {
    await db
      .update(deviceTokens)
      .set({ userId: session.user.id, platform: body.platform, updatedAt: new Date() })
      .where(eq(deviceTokens.token, body.token))
  } else {
    await db.insert(deviceTokens).values({
      userId: session.user.id,
      token: body.token,
      platform: body.platform,
    })
  }

  return { ok: true }
})
```

- [ ] **Step 5: Run DB migration**

```bash
bun run db:gen
bun run db:push
```

- [ ] **Step 6: Commit**

```bash
git add server/db/schema/device-tokens.ts server/db/schema/index.ts server/api/notifications/register.post.ts server/lib/push.ts
git commit -m "feat: add device tokens schema, push notification server, and registration endpoint"
```

---

## Task 17: Push Notification & Geolocation Client Composables

**Files:**
- Create: `app/composables/useAppNotifications.ts`
- Create: `app/composables/useFlightAlerts.ts`

- [ ] **Step 1: Create `app/composables/useAppNotifications.ts`**

```ts
import { Capacitor } from "@capacitor/core"
import { PushNotifications } from "@capacitor/push-notifications"

export function useAppNotifications() {
  const registered = ref(false)

  async function register() {
    if (!Capacitor.isNativePlatform() || registered.value) return

    const permission = await PushNotifications.requestPermissions()
    if (permission.receive !== "granted") return

    await PushNotifications.register()

    PushNotifications.addListener("registration", async (token) => {
      const platform = Capacitor.getPlatform() as "ios" | "android"
      await $fetch("/api/notifications/register", {
        method: "POST",
        body: { token: token.value, platform },
      })
      registered.value = true
    })

    PushNotifications.addListener("registrationError", (error) => {
      console.error("Push registration failed:", error)
    })

    PushNotifications.addListener("pushNotificationReceived", (notification) => {
      console.log("Push received:", notification)
    })

    PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
      const tripId = action.notification.data?.tripId
      if (tripId) {
        navigateTo(`/trips/${tripId}`)
      }
    })
  }

  return { register, registered }
}
```

- [ ] **Step 2: Create `app/composables/useFlightAlerts.ts`**

```ts
import { Capacitor } from "@capacitor/core"
import { LocalNotifications } from "@capacitor/local-notifications"

export function useFlightAlerts() {
  async function scheduleFlightReminder(flight: {
    id: string
    flightNumber: string
    departureAirport: string | null
    arrivalAirport: string | null
    departureTime: string | null
  }) {
    if (!Capacitor.isNativePlatform() || !flight.departureTime) return

    const permission = await LocalNotifications.requestPermissions()
    if (permission.display !== "granted") return

    const departureDate = new Date(flight.departureTime)
    const reminderDate = new Date(departureDate.getTime() - 3 * 60 * 60 * 1000) // 3 hours before

    // Don't schedule if reminder time is in the past
    if (reminderDate <= new Date()) return

    await LocalNotifications.schedule({
      notifications: [
        {
          id: hashStringToInt(flight.id),
          title: `Flight ${flight.flightNumber} in 3 hours`,
          body: `${flight.departureAirport ?? "?"} → ${flight.arrivalAirport ?? "?"}`,
          schedule: { at: reminderDate },
          extra: { flightId: flight.id },
        },
      ],
    })
  }

  async function cancelFlightReminder(flightId: string) {
    if (!Capacitor.isNativePlatform()) return
    await LocalNotifications.cancel({
      notifications: [{ id: hashStringToInt(flightId) }],
    })
  }

  return { scheduleFlightReminder, cancelFlightReminder }
}

// Local notifications require numeric IDs — hash the UUID to an integer
function hashStringToInt(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash // Convert to 32-bit integer
  }
  return Math.abs(hash)
}
```

- [ ] **Step 3: Commit**

```bash
git add app/composables/useAppNotifications.ts app/composables/useFlightAlerts.ts
git commit -m "feat: add push notification and flight alert composables"
```

---

## Task 18: Wire Push Notifications into Passport Expiry Task

**Files:**
- Modify: `server/tasks/check-passport-expiry.ts`

- [ ] **Step 1: Add dual-channel sending**

Read the current `server/tasks/check-passport-expiry.ts` to understand the existing logic. After each email send, add a push notification call.

Import the push utility:

```ts
import { sendPushNotification } from "../lib/push"
```

After each `sendPassportExpiryEmail(...)` call (or wherever the email is sent), add:

```ts
await sendPushNotification(passport.userId, {
  title: "Passport Expiring Soon",
  body: `Your ${countryName} passport expires in ${timeUntil}. Consider renewing it.`,
  data: { type: "passport_expiry" },
})
```

The exact integration depends on the current file structure — read it and add the push call alongside the existing email call.

- [ ] **Step 2: Commit**

```bash
git add server/tasks/check-passport-expiry.ts
git commit -m "feat: add push notifications to passport expiry reminders"
```

---

## Task 19: Splash Screen Hide & Geolocation Composable

**Files:**
- Create: `app/plugins/capacitor.client.ts`
- Create: `app/composables/useGeolocation.ts`

- [ ] **Step 1: Create `app/plugins/capacitor.client.ts`**

This client-only plugin hides the splash screen after the app mounts and registers for push notifications:

```ts
import { Capacitor } from "@capacitor/core"

export default defineNuxtPlugin(() => {
  if (!Capacitor.isNativePlatform()) return

  // Hide splash screen after app is ready
  import("@capacitor/splash-screen").then(({ SplashScreen }) => {
    SplashScreen.hide({ fadeOutDuration: 300 })
  })
})
```

- [ ] **Step 2: Create `app/composables/useGeolocation.ts`**

```ts
import { Capacitor } from "@capacitor/core"
import { Geolocation } from "@capacitor/geolocation"

export function useGeolocation() {
  const position = ref<{ lat: number; lng: number } | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function getCurrentPosition() {
    loading.value = true
    error.value = null

    try {
      if (Capacitor.isNativePlatform()) {
        const permission = await Geolocation.requestPermissions()
        if (permission.location !== "granted") {
          error.value = "Location permission denied"
          return null
        }
      }

      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true })
      position.value = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
      }
      return position.value
    } catch (e) {
      error.value = e instanceof Error ? e.message : "Failed to get location"
      return null
    } finally {
      loading.value = false
    }
  }

  return { position, loading, error, getCurrentPosition }
}
```

- [ ] **Step 3: Commit**

```bash
git add app/plugins/capacitor.client.ts app/composables/useGeolocation.ts
git commit -m "feat: add splash screen hide plugin and geolocation composable"
```

---

## Task 20: Verify & Test

- [ ] **Step 1: Run the dev server and check for build errors**

```bash
bun run dev
```

Fix any import errors or TypeScript issues.

- [ ] **Step 2: Test web app functionality**

Open in browser and verify:
- Dashboard loads, pull-to-refresh works
- Trip detail tabs render as ion-segment
- Confirm dialog (delete trip) shows as action sheet from bottom
- AddActivityModal opens as draggable bottom sheet
- Theme toggle on settings uses ion-segment
- Activity log infinite scrolls instead of paginating
- FAB button visible on mobile viewport, hidden on desktop

- [ ] **Step 3: Run linting**

```bash
bun run check
```

Fix any issues.

- [ ] **Step 4: Commit any fixes**

```bash
git add -A
git commit -m "fix: resolve build and lint issues from Ionic integration"
```

---

## Task 21: Initialize Capacitor Platform Projects

- [ ] **Step 1: Build the CSR version**

```bash
CAPACITOR=1 bun run generate
```

- [ ] **Step 2: Initialize iOS and Android projects**

```bash
npx cap add ios
npx cap add android
npx cap sync
```

- [ ] **Step 3: Verify Capacitor sync**

```bash
npx cap ls
```

Expected: both `ios` and `android` listed.

- [ ] **Step 4: Commit Capacitor config changes (not the ios/android dirs — they're gitignored)**

```bash
git add capacitor.config.ts package.json
git commit -m "chore: initialize Capacitor platform projects"
```
