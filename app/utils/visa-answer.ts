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

export type VisaTone = "good" | "info" | "warn"

export interface VisaAnswer {
  text: string
  tone: VisaTone
  action: "add-passport" | "details" | null
}

export const VISA_LOOK: Readonly<Record<VisaTone, { box: string; icon: string }>> = {
  good: { box: "border-forest-200 bg-forest-50 text-forest-700", icon: "lucide:check-circle" },
  info: { box: "border-ocean-200 bg-ocean-50 text-ocean-700", icon: "lucide:info" },
  warn: { box: "border-amber-200 bg-amber-50 text-amber-700", icon: "lucide:file-text" },
}

const ANSWERS: Readonly<
  Record<string, { text: string; tone: VisaTone; stay: (d: string) => string }>
> = {
  "visa-free": { text: "No visa needed", tone: "good", stay: (d) => ` for up to ${d}` },
  "visa-on-arrival": {
    text: "You can get a visa when you arrive",
    tone: "info",
    stay: (d) => `, for up to ${d}`,
  },
  evisa: {
    text: "You need an eVisa before you travel",
    tone: "warn",
    stay: (d) => `, for up to ${d}`,
  },
  "visa-required": {
    text: "You need a visa before you travel",
    tone: "warn",
    stay: (d) => `, for up to ${d}`,
  },
}

export const visaTone = (visaStatus: string): VisaTone => ANSWERS[visaStatus]?.tone ?? "info"

export function visaAnswer(input: {
  passport: string | null
  destination: string
  status?: VisaRule
}): VisaAnswer {
  const { passport, destination, status } = input
  if (!passport) {
    return { text: "Add your passport to see visa rules.", tone: "info", action: "add-passport" }
  }
  if (passport === destination) {
    return {
      text: "This is your passport country, so you don't need a visa.",
      tone: "good",
      action: null,
    }
  }
  const known = status && ANSWERS[status.visaStatus]
  if (!known) {
    return {
      text: "We don't have an answer for this passport yet.",
      tone: "info",
      action: "details",
    }
  }
  const days = status.maxStayDays
  const stay = days ? known.stay(`${days} ${days === 1 ? "day" : "days"}`) : ""
  return { text: `${known.text}${stay}.`, tone: known.tone, action: "details" }
}
