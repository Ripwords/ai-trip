import { deepseek } from "@ai-sdk/deepseek"

/**
 * Model registry — swap models per handler without touching business logic.
 *
 * DeepSeek is the only provider. Both keys run DeepSeek V4 Flash in
 * NON-THINKING mode by default (see AI_PROVIDER_OPTIONS — the thinking default
 * is much slower and breaks streaming + tool round-trips). There is no
 * fallback vendor: without DEEPSEEK_API_KEY every AI call fails loudly.
 *
 * There is no web-search grounding either. Google Search grounding was a
 * Gemini-only feature, so every place fact the model names must still be
 * resolved through Google Places before it is shown.
 */
export const AI_MODELS = {
  default: "deepseek-v4-flash",
  discuss: "deepseek-v4-flash",
} as const

export type AIModelKey = keyof typeof AI_MODELS

/**
 * Provider options passed alongside every model call. DeepSeek V4 models
 * default to THINKING mode — a hidden reasoning_content phase that makes calls
 * slow, hides output from the stream, and breaks multi-turn tool-calling. We
 * force it off.
 */
export const AI_PROVIDER_OPTIONS = {
  deepseek: { thinking: { type: "disabled" } },
} as const

/**
 * Provider options for one call, given whether the traveler opted into thinking.
 *
 * Normal mode reproduces AI_PROVIDER_OPTIONS exactly: DeepSeek V4 enables
 * thinking BY DEFAULT (vendor docs, "Thinking Mode"), so it stays explicitly
 * off unless asked for.
 *
 * `reasoningEffort: "low"` is a deliberate choice, not a placeholder. DeepSeek's
 * default effort is "high"; on deepseek-v4-flash the levels map straight through
 * (low→low, high→high, max→max), so "low" is a genuinely cheaper, faster tier
 * rather than an alias. Our functions run under a 60s ceiling
 * (VERCEL_FUNCTION_MAX_DURATION_SECONDS) and the discuss tool phase is cut off
 * at 40s — at "high" effort a thinking turn spends that budget on a couple of
 * steps and gets its tools stripped before it can propose anything. "low" buys
 * back enough steps for the mode to be worth its 3x price here. Revisit if the
 * function ceiling ever rises.
 *
 * Only "low" | "high" | "max" are documented by DeepSeek. The provider's zod
 * enum also accepts "medium" and "xhigh"; those are not in the vendor's API and
 * should not be used.
 */
export function aiProviderOptions(thinking: boolean) {
  return thinking
    ? ({ deepseek: { thinking: { type: "enabled" }, reasoningEffort: "low" } } as const)
    : ({ deepseek: { thinking: { type: "disabled" } } } as const)
}

/**
 * Whether thinking mode can actually do anything right now.
 *
 * False without DEEPSEEK_API_KEY, when no call can reason. Endpoints MUST
 * consult this and downgrade both the mode AND the price, so the 3x multiplier
 * is never charged for a request that did not reason.
 */
export function thinkingAvailable(): boolean {
  return Boolean(process.env.DEEPSEEK_API_KEY)
}

export function getModel(key: AIModelKey = "default") {
  return deepseek(AI_MODELS[key])
}
