<script setup lang="ts">
interface ChecklistItem {
  id: string
  text: string
  checked: boolean
  sortOrder: number
  category: string | null
}

interface Checklist {
  id: string
  name: string
  items: ChecklistItem[]
}

interface PackingTemplate {
  id: string
  name: string
  description: string | null
  isGlobal: boolean
  items: { text: string; category: string }[]
}

const props = defineProps<{
  tripId: string
  /** Viewers can read but not tick or edit; every write here is editor-only. */
  readonly?: boolean
}>()

const toast = useToast()

const {
  data: checklists,
  error,
  refresh,
} = await useFetch<Checklist[]>(`/api/trips/${props.tripId}/checklists`)
useKeepLastLoaded(checklists, error, () =>
  toast.error("Couldn't refresh the checklists. Showing what was here before."),
)

const expandedLists = ref<Set<string>>(new Set())
const newListName = ref("")
const newItemTexts = ref<Record<string, string>>({})
const newItemCategories = ref<Record<string, string>>({})
const editingListId = ref<string | null>(null)
const editingListName = ref("")
const editingItemId = ref<string | null>(null)
const editingItemText = ref("")
const openMenu = ref<string | null>(null)
const creating = ref(false)
const addingTo = ref<string | null>(null)

const vFocus = { mounted: (el: HTMLElement) => el.focus() }

const templateTarget = ref<Checklist | null>(null)
const templates = ref<PackingTemplate[]>([])
const templatesState = ref<"loading" | "ready" | "failed">("loading")
const applyingTemplate = ref<string | null>(null)
const showSaveTemplateForm = ref<string | null>(null)
const saveTemplateName = ref("")
const savingTemplate = ref(false)

const templateDialog = ref<HTMLElement | null>(null)
const templateHeadingId = useId()
useModalA11y(templateDialog, {
  isOpen: () => templateTarget.value !== null,
  onClose: closeTemplates,
})
useBodyScrollLock(() => templateTarget.value !== null)

function toggleList(id: string) {
  if (expandedLists.value.has(id)) {
    expandedLists.value.delete(id)
  } else {
    expandedLists.value.add(id)
  }
}

const allCategories = computed(() => {
  const cats = new Set<string>()
  checklists.value?.forEach((cl) => {
    cl.items.forEach((item) => {
      if (item.category) cats.add(item.category)
    })
  })
  return Array.from(cats).toSorted()
})

function groupByCategory(items: ChecklistItem[]): { category: string; items: ChecklistItem[] }[] {
  const groups: Record<string, ChecklistItem[]> = {}
  for (const item of items) {
    const cat = item.category || "Other"
    if (!groups[cat]) groups[cat] = []
    groups[cat].push(item)
  }
  return Object.entries(groups).map(([category, items]) => ({ category, items }))
}

const categoryColors: Record<string, string> = {
  Clothes: "bg-ocean-50 text-ocean-700",
  Toiletries: "bg-pink-50 text-pink-700",
  Electronics: "bg-ocean-50 text-ocean-700",
  Documents: "bg-sand-200 text-sand-700",
  Gear: "bg-forest-50 text-forest-700",
  Accessories: "bg-purple-50 text-purple-700",
}

function getCategoryClass(category: string): string {
  return categoryColors[category] || "bg-sand-100 text-sand-600"
}

async function createChecklist() {
  const name = newListName.value.trim()
  if (!name || creating.value) return
  creating.value = true
  try {
    const created = await $fetch<{ id: string }>(`/api/trips/${props.tripId}/checklists`, {
      method: "POST",
      body: { name },
    })
    newListName.value = ""
    expandedLists.value.add(created.id)
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to create checklist:", e)
    toast.error("Couldn't add the list. Please try again.")
  } finally {
    creating.value = false
  }
}

const { confirm } = useConfirm()

function itemCount(count: number): string {
  return count === 1 ? "1 item" : `${count} items`
}

async function deleteChecklist(checklist: Checklist) {
  const ok = await confirm({
    title: `Delete “${checklist.name}”?`,
    message: checklist.items.length
      ? `Its ${itemCount(checklist.items.length)} will be deleted too. This can't be undone.`
      : "This can't be undone.",
    confirmText: "Delete list",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${checklist.id}`, {
      method: "DELETE",
    })
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to delete checklist:", e)
    toast.error("Couldn't delete the list. Please try again.")
  }
}

/** Shows a change before the server confirms it. */
function patchItem(itemId: string, patch: Partial<ChecklistItem>) {
  checklists.value = checklists.value?.map((list) => ({
    ...list,
    items: list.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
  }))
}

function patchListName(checklistId: string, name: string) {
  checklists.value = checklists.value?.map((list) =>
    list.id === checklistId ? { ...list, name } : list,
  )
}

function closeTemplates() {
  const listId = templateTarget.value?.id
  templateTarget.value = null
  if (listId) nextTick(() => document.getElementById(`list-${listId}`)?.focus())
}

/** Closes the field and puts focus back on the control that opened it. */
function stopEditing(returnTo: string) {
  editingListId.value = null
  editingItemId.value = null
  nextTick(() => document.getElementById(returnTo)?.focus())
}

function startEditList(checklist: Checklist) {
  openMenu.value = null
  editingListId.value = checklist.id
  editingListName.value = checklist.name
}

async function saveListName(checklist: Checklist) {
  if (editingListId.value !== checklist.id) return
  editingListId.value = null
  const name = editingListName.value.trim()
  if (!name || name === checklist.name) return
  patchListName(checklist.id, name)
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${checklist.id}`, {
      method: "PUT",
      body: { name },
    })
  } catch (e: unknown) {
    console.error("Failed to update checklist:", e)
    patchListName(checklist.id, checklist.name)
    toast.error("Couldn't rename the list. Please try again.")
  }
}

async function toggleItem(checklistId: string, item: ChecklistItem) {
  const checked = !item.checked
  patchItem(item.id, { checked })
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${checklistId}/items/${item.id}`, {
      method: "PUT",
      body: { checked },
    })
  } catch (e: unknown) {
    console.error("Failed to toggle item:", e)
    patchItem(item.id, { checked: !checked })
    toast.error(`Couldn't save the tick on “${item.text}”. Please try again.`)
  }
}

async function addItem(checklistId: string) {
  const text = (newItemTexts.value[checklistId] ?? "").trim()
  if (!text || addingTo.value) return
  const category = (newItemCategories.value[checklistId] ?? "").trim() || undefined
  addingTo.value = checklistId
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${checklistId}/items`, {
      method: "POST",
      body: { text, category },
    })
    newItemTexts.value[checklistId] = ""
    document.getElementById(`new-item-${checklistId}`)?.focus()
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to add item:", e)
    toast.error("Couldn't add the item. Please try again.")
  } finally {
    addingTo.value = null
  }
}

function startEditItem(item: ChecklistItem) {
  if (props.readonly) return
  editingItemId.value = item.id
  editingItemText.value = item.text
}

async function saveItemText(checklistId: string, item: ChecklistItem) {
  if (editingItemId.value !== item.id) return
  editingItemId.value = null
  const text = editingItemText.value.trim()
  if (!text || text === item.text) return
  patchItem(item.id, { text })
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${checklistId}/items/${item.id}`, {
      method: "PUT",
      body: { text },
    })
  } catch (e: unknown) {
    console.error("Failed to update item:", e)
    patchItem(item.id, { text: item.text })
    toast.error("Couldn't save the item. Please try again.")
  }
}

async function removeItem(checklistId: string, item: ChecklistItem) {
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${checklistId}/items/${item.id}`, {
      method: "DELETE",
    })
    toast.withAction(`Removed “${item.text}”.`, {
      label: "Undo",
      onClick: () => void restoreItem(checklistId, item),
    })
    await refresh()
    nextTick(() => document.getElementById(`list-${checklistId}`)?.focus())
  } catch (e: unknown) {
    console.error("Failed to remove item:", e)
    toast.error("Couldn't remove the item. Please try again.")
  }
}

async function restoreItem(checklistId: string, item: ChecklistItem) {
  const url = `/api/trips/${props.tripId}/checklists/${checklistId}/items`
  try {
    const restored = await $fetch<{ id: string }>(url, {
      method: "POST",
      body: { text: item.text, category: item.category, sortOrder: item.sortOrder },
    })
    if (item.checked) {
      await $fetch(`${url}/${restored.id}`, { method: "PUT", body: { checked: true } })
    }
  } catch (e: unknown) {
    console.error("Failed to restore item:", e)
    toast.error(`Couldn't put “${item.text}” back. Please add it again.`)
  }
  await refresh()
}

async function loadTemplates() {
  templatesState.value = "loading"
  try {
    templates.value = await $fetch<PackingTemplate[]>("/api/packing-templates")
    templatesState.value = "ready"
  } catch {
    templatesState.value = "failed"
  }
}

function openTemplateModal(checklist: Checklist) {
  openMenu.value = null
  templateTarget.value = checklist
  void loadTemplates()
}

async function loadTemplate(templateId: string) {
  const target = templateTarget.value
  if (!target || applyingTemplate.value) return
  applyingTemplate.value = templateId
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${target.id}/load-template`, {
      method: "POST",
      body: { templateId },
    })
    closeTemplates()
    expandedLists.value.add(target.id)
    await refresh()
  } catch (e: unknown) {
    console.error("Failed to load template:", e)
    toast.error("Couldn't add that template. Please try again.")
  } finally {
    applyingTemplate.value = null
  }
}

async function deleteTemplate(template: PackingTemplate) {
  const ok = await confirm({
    title: `Delete “${template.name}”?`,
    message: "Checklists already made from this template are kept.",
    confirmText: "Delete template",
    destructive: true,
  })
  if (!ok) return
  try {
    await $fetch(`/api/packing-templates/${template.id}`, {
      method: "DELETE",
    })
    templates.value = templates.value.filter((t) => t.id !== template.id)
  } catch (e: unknown) {
    console.error("Failed to delete template:", e)
    toast.error("Couldn't delete the template. Please try again.")
  }
}

function openSaveTemplate(checklist: Checklist) {
  openMenu.value = null
  showSaveTemplateForm.value = checklist.id
  saveTemplateName.value = checklist.name
}

function closeSaveTemplate(checklistId: string) {
  showSaveTemplateForm.value = null
  nextTick(() => document.getElementById(`list-${checklistId}`)?.focus())
}

async function saveAsTemplate(checklistId: string) {
  const name = saveTemplateName.value.trim()
  if (!name || savingTemplate.value) return
  savingTemplate.value = true
  try {
    await $fetch(`/api/trips/${props.tripId}/checklists/${checklistId}/save-as-template`, {
      method: "POST",
      body: { name },
    })
    closeSaveTemplate(checklistId)
    toast.success(`Saved “${name}” as a template. You can use it on any trip.`)
  } catch (e: unknown) {
    console.error("Failed to save template:", e)
    toast.error("Couldn't save the template. Please try again.")
  } finally {
    savingTemplate.value = false
  }
}

function checkedCount(checklist: Checklist): number {
  return checklist.items.filter((i) => i.checked).length
}
</script>

<template>
  <div class="rounded-2xl border border-sand-200 bg-white p-4 sm:p-6">
    <h3 class="text-base font-semibold text-sand-900">Checklists</h3>

    <div v-if="error && !checklists" role="alert" class="mt-3 space-y-3">
      <p class="text-sm text-sand-700">Couldn't load the checklists.</p>
      <AppButton @click="refresh()">Try again</AppButton>
    </div>

    <p v-else-if="!checklists?.length" class="mt-1 text-sm text-sand-600">
      {{
        readonly
          ? "No checklists yet."
          : "Keep track of what to pack, book or buy. Everyone on the trip sees the same lists."
      }}
    </p>

    <div v-else class="mt-4 space-y-3">
      <div
        v-for="checklist in checklists"
        :key="checklist.id"
        class="rounded-xl border border-sand-200"
      >
        <!-- List header -->
        <div class="flex items-center justify-between gap-1 p-1">
          <input
            v-if="editingListId === checklist.id"
            v-model="editingListName"
            v-focus
            type="text"
            aria-label="List name"
            class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus flex-1"
            @keydown.enter.prevent="(saveListName(checklist), stopEditing(`list-${checklist.id}`))"
            @keydown.esc.stop="stopEditing(`list-${checklist.id}`)"
            @blur="saveListName(checklist)"
          />
          <button
            v-else
            :id="`list-${checklist.id}`"
            type="button"
            class="flex min-w-0 flex-1 items-center gap-2 min-h-11 rounded-lg px-2 text-left text-sm font-medium text-sand-900 hover:bg-sand-50 focus-ring"
            :aria-expanded="expandedLists.has(checklist.id)"
            @click="toggleList(checklist.id)"
          >
            <Icon
              name="lucide:chevron-right"
              class="h-4 w-4 shrink-0 text-sand-500 transition-transform"
              :class="{ 'rotate-90': expandedLists.has(checklist.id) }"
            />
            <span class="truncate">{{ checklist.name }}</span>
            <span v-if="checklist.items.length" class="shrink-0 font-normal text-sand-600">
              {{ checkedCount(checklist) }} of {{ checklist.items.length }} done
            </span>
          </button>
          <div v-if="!readonly" class="flex shrink-0">
            <PopoverButton
              :open="openMenu === checklist.id"
              icon="lucide:more-horizontal"
              :label="`Options for ${checklist.name}`"
              @update:open="openMenu = $event ? checklist.id : null"
            >
              <button
                type="button"
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
                @click="openTemplateModal(checklist)"
              >
                <Icon name="lucide:package-plus" class="h-4 w-4 text-sand-500" />
                Add from a template
              </button>
              <button
                v-if="checklist.items.length"
                type="button"
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
                @click="openSaveTemplate(checklist)"
              >
                <Icon name="lucide:save" class="h-4 w-4 text-sand-500" />
                Save as a template
              </button>
              <button
                type="button"
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-sand-700 hover:bg-sand-50"
                @click="startEditList(checklist)"
              >
                <Icon name="lucide:pencil" class="h-4 w-4 text-sand-500" />
                Rename list
              </button>
              <button
                type="button"
                class="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-ring text-red-700 hover:bg-red-50"
                @click="((openMenu = null), deleteChecklist(checklist))"
              >
                <Icon name="lucide:trash-2" class="h-4 w-4" />
                Delete list
              </button>
            </PopoverButton>
          </div>
        </div>

        <form
          v-if="showSaveTemplateForm === checklist.id"
          class="flex flex-wrap gap-2 border-t border-sand-200 p-3"
          @submit.prevent="saveAsTemplate(checklist.id)"
          @keydown.esc="closeSaveTemplate(checklist.id)"
        >
          <input
            v-model="saveTemplateName"
            v-focus
            type="text"
            aria-label="Template name"
            placeholder="Template name"
            class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus basis-full sm:flex-1 sm:basis-0"
          />
          <AppButton type="submit" look="primary" :loading="savingTemplate" loading-text="Saving…">
            Save template
          </AppButton>
          <AppButton look="quiet" @click="closeSaveTemplate(checklist.id)">Cancel</AppButton>
        </form>

        <div v-if="expandedLists.has(checklist.id)" class="border-t border-sand-200 p-3">
          <p v-if="!checklist.items.length" class="mb-2 text-sm text-sand-600">
            {{ readonly ? "Nothing on this list yet." : "Nothing here yet. Add the first item." }}
          </p>
          <div v-for="group in groupByCategory(checklist.items)" :key="group.category" class="mb-2">
            <span
              v-if="checklist.items.some((i) => i.category)"
              class="inline-block rounded-full px-2.5 py-0.5 text-sm font-medium"
              :class="getCategoryClass(group.category)"
            >
              {{ group.category }}
            </span>
            <div
              v-for="item in group.items"
              :key="item.id"
              class="flex items-center justify-between gap-1"
            >
              <input
                v-if="editingItemId === item.id"
                v-model="editingItemText"
                v-focus
                type="text"
                aria-label="Item"
                class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus flex-1"
                @keydown.enter.prevent="
                  (saveItemText(checklist.id, item), stopEditing(`edit-item-${item.id}`))
                "
                @keydown.esc.stop="stopEditing(`edit-item-${item.id}`)"
                @blur="saveItemText(checklist.id, item)"
              />
              <label
                v-else
                class="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1 text-sm"
                :class="{ 'cursor-pointer': !readonly }"
              >
                <input
                  type="checkbox"
                  :checked="item.checked"
                  :disabled="readonly"
                  class="h-5 w-5 shrink-0 accent-(--color-cta) focus-ring"
                  @change="toggleItem(checklist.id, item)"
                />
                <span
                  class="min-w-0 break-words"
                  :class="item.checked ? 'text-sand-600 line-through' : 'text-sand-800'"
                >
                  {{ item.text }}
                </span>
              </label>
              <div v-if="!readonly && editingItemId !== item.id" class="flex shrink-0">
                <AppButton
                  :id="`edit-item-${item.id}`"
                  look="quiet"
                  icon="lucide:pencil"
                  :label="`Edit ${item.text}`"
                  @click="startEditItem(item)"
                />
                <AppButton
                  look="quiet"
                  icon="lucide:x"
                  :label="`Remove ${item.text}`"
                  @click="removeItem(checklist.id, item)"
                />
              </div>
            </div>
          </div>

          <form
            v-if="!readonly"
            class="flex flex-wrap gap-2"
            @submit.prevent="addItem(checklist.id)"
          >
            <input
              :id="`new-item-${checklist.id}`"
              v-model="newItemTexts[checklist.id]"
              type="text"
              :aria-label="`New item for ${checklist.name}`"
              placeholder="Add an item"
              class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus basis-full sm:flex-1 sm:basis-0"
            />
            <input
              v-model="newItemCategories[checklist.id]"
              type="text"
              list="category-suggestions"
              aria-label="Category (optional)"
              placeholder="Category (optional)"
              class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus flex-1 sm:w-44 sm:flex-none"
            />
            <AppButton type="submit" :loading="addingTo === checklist.id" loading-text="Adding…">
              Add item
            </AppButton>
          </form>
        </div>
      </div>
    </div>

    <form v-if="!readonly && checklists" class="mt-4 flex gap-2" @submit.prevent="createChecklist">
      <input
        v-model="newListName"
        type="text"
        aria-label="New list name"
        placeholder="New list, e.g. Packing"
        class="min-h-11 min-w-0 rounded-lg border border-sand-300 px-3 py-2 text-sm input-focus flex-1"
      />
      <AppButton type="submit" class="shrink-0" :loading="creating" loading-text="Adding…">
        Add list
      </AppButton>
    </form>

    <datalist id="category-suggestions">
      <option v-for="cat in allCategories" :key="cat" :value="cat" />
    </datalist>

    <Teleport to="body">
      <Transition
        enter-active-class="duration-200 ease-out"
        enter-from-class="opacity-0"
        enter-to-class="opacity-100"
        leave-active-class="duration-150 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div
          v-if="templateTarget"
          class="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"
          @click.self="closeTemplates"
        >
          <div
            ref="templateDialog"
            role="dialog"
            aria-modal="true"
            :aria-labelledby="templateHeadingId"
            tabindex="-1"
            class="flex max-h-[85dvh] w-full max-w-md flex-col rounded-2xl border border-sand-200 bg-white shadow-2xl focus:outline-none"
          >
            <div
              class="flex items-start justify-between gap-3 border-b border-sand-200 py-3 pl-6 pr-3"
            >
              <div class="min-w-0 pt-1.5">
                <h2 :id="templateHeadingId" class="font-display text-lg text-sand-900">
                  Add from a template
                </h2>
                <p class="text-sm text-sand-600">
                  Its items join “{{ templateTarget.name }}”. What's there already stays.
                </p>
              </div>
              <AppButton look="quiet" icon="lucide:x" label="Close" @click="closeTemplates" />
            </div>

            <div class="min-h-0 space-y-2 overflow-y-auto p-4">
              <p
                v-if="templatesState === 'loading'"
                role="status"
                class="p-2 text-sm text-sand-600"
              >
                Loading templates…
              </p>
              <div v-else-if="templatesState === 'failed'" role="alert" class="space-y-3 p-2">
                <p class="text-sm text-sand-700">Couldn't load the templates.</p>
                <AppButton @click="loadTemplates">Try again</AppButton>
              </div>
              <p v-else-if="!templates.length" class="p-2 text-sm text-sand-600">
                No templates yet. Open a list's options and choose “Save as a template”.
              </p>
              <div v-for="tmpl in templates" v-else :key="tmpl.id" class="flex items-center gap-1">
                <button
                  type="button"
                  class="min-h-11 min-w-0 flex-1 rounded-xl border border-sand-200 p-3 text-left transition hover:border-sand-300 hover:bg-sand-50 focus-ring"
                  :aria-busy="applyingTemplate === tmpl.id"
                  @click="loadTemplate(tmpl.id)"
                >
                  <span class="flex items-center justify-between gap-3 text-sm">
                    <span class="min-w-0 font-medium text-sand-900">{{ tmpl.name }}</span>
                    <span class="shrink-0 text-sand-600">
                      {{ applyingTemplate === tmpl.id ? "Adding…" : itemCount(tmpl.items.length) }}
                    </span>
                  </span>
                  <span v-if="tmpl.description" class="mt-0.5 block text-sm text-sand-600">
                    {{ tmpl.description }}
                  </span>
                </button>
                <AppButton
                  v-if="!tmpl.isGlobal"
                  look="quiet-danger"
                  icon="lucide:trash-2"
                  :label="`Delete template ${tmpl.name}`"
                  @click="deleteTemplate(tmpl)"
                />
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
