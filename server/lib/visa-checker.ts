import "zod/compile"
import { generateText, Output } from "ai"
import { getModel, AI_PROVIDER_OPTIONS } from "./ai-config"
import { z } from "zod"

const visaResultSchema = z.object({
  visaStatus: z.enum(["visa_free", "visa_on_arrival", "e_visa", "visa_required"]),
  maxStayDays: z.number().int().positive().nullable(),
  requirements: z.string().describe("Summary of visa requirements, documents needed, etc."),
  processingTime: z.string().nullable().describe("Typical processing time"),
  cost: z.string().nullable().describe("Visa cost if applicable"),
  notes: z
    .string()
    .nullable()
    .describe("Additional relevant info like COVID rules, transit visa needs"),
})

export type VisaResult = z.infer<typeof visaResultSchema>

export const checkVisaRequirements = defineCachedFunction(
  async (
    passportCountry: string,
    destinationCountry: string,
    passportCountryName: string,
    destinationCountryName: string,
  ): Promise<VisaResult> => {
    const result = await generateText({
      model: getModel(),
      providerOptions: AI_PROVIDER_OPTIONS,
      output: Output.object({ schema: visaResultSchema }),
      prompt: `You are a travel visa expert. Give the visa requirements for a traveler holding a ${passportCountryName} (${passportCountry}) passport who wants to visit ${destinationCountryName} (${destinationCountry}).

Provide accurate information about:
1. Whether a visa is required (visa_free, visa_on_arrival, e_visa, or visa_required)
2. Maximum allowed stay in days (for visa-free or visa on arrival)
3. What documents/requirements are needed
4. Typical processing time if a visa application is needed
5. Cost of the visa if applicable
6. Any additional notes (special conditions, transit visa needs, etc.)

Be specific and factual. If you are not confident, say so in the notes — do not guess. You cannot check live sources and visa policies change, so the notes must tell the traveler to confirm with the destination's official immigration or foreign-ministry website.`,
    })

    // Throw rather than assert with `!`, so an empty result is never cached.
    if (!result.output) throw new Error("visa details: model returned no structured output")
    return result.output
  },
  {
    maxAge: 60 * 60 * 24 * 7, // 7 days — visa policy can shift; keep results reasonably fresh.
    name: "visa-ai-details",
    getKey: (passportCountry: string, destinationCountry: string) =>
      `${passportCountry}:${destinationCountry}`,
  },
)
