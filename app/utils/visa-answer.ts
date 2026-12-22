export interface VisaRule {
  visaStatus: string
  maxStayDays: number | null
}

const RULES: Readonly<Record<string, string>> = {
  "visa-free": "Visa-free",
  "visa-on-arrival": "Visa on arrival",
  evisa: "eVisa needed",
  "visa-required": "Visa needed",
}

export function visaShort(rule: VisaRule | null): string | null {
  const text = rule && RULES[rule.visaStatus]
  if (!text) return null
  if (!rule.maxStayDays) return text
  return `${text}, ${rule.maxStayDays} ${rule.maxStayDays === 1 ? "day" : "days"}`
}

export interface LoadedRules {
  passport: string | null
  rules: Record<string, VisaRule>
}

/** Rules for another passport are never shown while the new ones load. */
export function rulesFor(
  loaded: LoadedRules | null | undefined,
  passport: string | null,
): Record<string, VisaRule> {
  return passport && loaded?.passport === passport ? loaded.rules : {}
}
