import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const panel = readFileSync(new URL("./components/ChecklistPanel.vue", import.meta.url), "utf8")
const fn = (name: string) => panel.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`))?.[0] ?? ""

describe("the checklist panel", () => {
  it("ticks an item straight away and puts it back if the save fails", () => {
    const body = fn("toggleItem")
    expect(body.indexOf("patchItem(")).toBeLessThan(body.indexOf("await $fetch"))
    expect(body.slice(body.indexOf("catch"))).toContain("patchItem(")
  })

  it("offers Undo when an item is removed, in the same place with the same tick", () => {
    expect(fn("removeItem")).toContain("toast.withAction(")
    const undo = fn("restoreItem")
    expect(undo).toContain("sortOrder: item.sortOrder")
    expect(undo).toContain("checked: true")
  })

  it("saves a rename once, although Enter also takes the field away", () => {
    expect(fn("saveListName")).toContain("if (editingListId.value !== checklist.id) return")
    expect(fn("saveItemText")).toContain("if (editingItemId.value !== item.id) return")
  })

  it("lets Escape leave a rename without saving", () => {
    expect(panel.match(/@keydown\.esc\.stop="stopEditing/g)).toHaveLength(2)
  })

  it("has no field inside the button that opens a list", () => {
    const opener = panel.match(/<button(?:(?!<\/button>)[\s\S])*toggleList[\s\S]*?<\/button>/)?.[0]
    expect(opener).toBeDefined()
    expect(opener).not.toContain("<input")
    expect(opener).toContain(":aria-expanded")
  })

  it("names the list in its delete dialog", () => {
    expect(fn("deleteChecklist")).toContain("Delete “${checklist.name}”?")
  })

  it("says when the lists or the templates could not be loaded", () => {
    expect(panel.match(/role="alert"/g)).toHaveLength(2)
    expect(panel).toContain("useKeepLastLoaded(")
  })

  it("opens the template picker as a real dialog", () => {
    expect(panel).toContain("useModalA11y(")
    expect(panel).toContain('role="dialog"')
  })
})
