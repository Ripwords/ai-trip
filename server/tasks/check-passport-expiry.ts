import { db } from "../db"
import { userPassports, user } from "../db/schema"
import { and, isNotNull, eq, lte, gt } from "drizzle-orm"
import { sendPassportExpiryEmail } from "../lib/email"
import { remind } from "../lib/push"
import { countries } from "#shared/utils/countries"
import { EXPIRY_REMINDER_MILESTONES } from "../../app/utils/passport-renewal"
import type { ExpiryReminderMilestone } from "../../app/utils/passport-renewal"

function addMonths(date: Date, months: number): Date {
  const result = new Date(date)
  result.setMonth(result.getMonth() + months)
  return result
}

function countryName(code: string): string {
  return countries.find((c) => c.alpha2 === code)?.name ?? code
}

export default defineTask({
  meta: {
    name: "check-passport-expiry",
    description: "Send email and push reminders for passports expiring within 6, 3, or 1 month",
  },
  async run() {
    const siteUrl = process.env.NUXT_PUBLIC_BETTER_AUTH_URL || "http://localhost:3000"
    const settingsUrl = `${siteUrl}/settings`

    // Find all passports with an expiry date set
    const passportsWithExpiry = await db
      .select({
        passportId: userPassports.id,
        userId: userPassports.userId,
        countryCode: userPassports.countryCode,
        expiryDate: userPassports.expiryDate,
        lastExpiryReminder: userPassports.lastExpiryReminder,
      })
      .from(userPassports)
      .where(
        and(
          isNotNull(userPassports.expiryDate),
          gt(userPassports.expiryDate, new Date().toISOString().split("T")[0]!),
        ),
      )

    const now = new Date()
    let sent = 0

    for (const passport of passportsWithExpiry) {
      if (!passport.expiryDate) continue

      const expiry = new Date(passport.expiryDate + "T00:00:00")

      // Determine which milestone we're at
      let currentMilestone: ExpiryReminderMilestone | null = null
      for (const milestone of EXPIRY_REMINDER_MILESTONES) {
        const threshold = addMonths(now, milestone.months)
        if (expiry <= threshold) {
          currentMilestone = milestone
          break // First match = most urgent
        }
      }

      if (!currentMilestone) continue // Not within any reminder window

      // Skip if we already sent this milestone
      if (passport.lastExpiryReminder === currentMilestone.key) continue

      // Keeps its own record of what was sent, so it doesn't wait on the email.
      await remind(
        passport.userId,
        `passport:${passport.passportId}:${currentMilestone.key}:${passport.expiryDate}`,
        "passport",
        {
          title: "Your passport expires soon",
          body: `Your ${countryName(passport.countryCode)} passport has less than ${currentMilestone.label} left. Many countries ask for 6 months.`,
          url: "/settings",
          tag: `passport:${passport.passportId}`,
        },
      )

      // Get the user's email
      const userData = await db.query.user.findFirst({
        where: eq(user.id, passport.userId),
        columns: { email: true, name: true },
      })

      if (!userData?.email) continue

      try {
        await sendPassportExpiryEmail({
          to: userData.email,
          userName: userData.name ?? "Traveler",
          countryName: countryName(passport.countryCode),
          expiryDate: passport.expiryDate,
          settingsUrl,
        })

        // Mark this milestone as sent
        await db
          .update(userPassports)
          .set({ lastExpiryReminder: currentMilestone.key })
          .where(eq(userPassports.id, passport.passportId))

        sent++
        console.log(
          `[passport-expiry] Sent ${currentMilestone.label} reminder for a ${passport.countryCode} passport`,
        )
      } catch (e) {
        console.error(`[passport-expiry] Failed to send a reminder:`, e)
      }
    }

    console.log(`[passport-expiry] Sent ${sent} reminder(s)`)
    return { result: { sent } }
  },
})
