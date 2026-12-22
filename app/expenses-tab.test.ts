import { readFileSync } from "node:fs"
import { describe, expect, it } from "bun:test"

const source = readFileSync(new URL("./components/ExpenseTracker.vue", import.meta.url), "utf8")
const template = source.slice(source.indexOf("<template>"))
const fn = (name: string) =>
  source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`))?.[0] ?? ""

describe("the expenses tab", () => {
  it("names the expense in its buttons and in the delete dialog", () => {
    expect(fn("deleteExpense")).toContain("Delete ${expense.description}?")
    expect(fn("deleteReceipt")).toContain("Delete ${receipt.fileName}?")
    expect(template).toContain(':label="`Edit ${expense.description}`"')
    expect(template).toContain(':label="`Delete ${expense.description}`"')
  })

  it("has one main button at a time: add, then the form's own", () => {
    expect(template.match(/look="primary"/g)).toHaveLength(2)
    expect(template).toMatch(/v-if="!readonly && !showAddForm"/)
    expect(template).toContain('editingExpenseId ? "Save expense" : "Add expense"')
  })

  it("says it saved, passes on the server's reason and gives focus back", () => {
    expect(fn("submitExpense")).toContain("toast.success(")
    expect(fn("closeForm")).toContain("focus()")
    expect(fn("deleteExpense")).toContain("getElementById(addButtonId)?.focus()")
    expect(source.match(/toast\.error\(\s*reason\(e, /g)?.length).toBeGreaterThanOrEqual(4)
  })

  it("labels every person's share of a split", () => {
    expect(template).toContain(':aria-label="`${m.user.name}: ')
  })

  it("does not pretend a custom split applies before anyone is picked", () => {
    expect(source).toContain("Until then it's split equally.")
  })

  it("closes the receipt with Esc wherever focus is", () => {
    expect(source).toMatch(/useModalA11y\(receiptDialog/)
  })

  it("keeps separator dots out of a row that wraps", () => {
    expect(template).not.toMatch(/· (split|\{\{ activityName)/)
  })
})
