import type { ReviewFinding } from "~/types/review"

export type ReviewFix =
  | { kind: "stay"; label: string; dayId: string }
  | { kind: "add-activity"; label: string; dayId: string }
  | { kind: "edit-activity"; label: string; dayId: string; activityId: string }
  | { kind: "go-to-day"; label: string; dayId: string }

/** The one place that decides what a finding's button says and does. Null means no button. */
export function reviewFix(
  finding: Pick<ReviewFinding, "code" | "dayId" | "stayDayId" | "activityIds">,
  canEdit: boolean,
): ReviewFix | null {
  const { code, dayId } = finding
  const goToDay: ReviewFix | null = dayId ? { kind: "go-to-day", label: "Go to day", dayId } : null
  if (!canEdit || code === "public-holiday" || code === "busy-period") return goToDay

  if (dayId) {
    if (code === "missing-start-point" || code === "missing-accommodation-coordinates") {
      return { kind: "stay", label: "Set accommodation", dayId: finding.stayDayId ?? dayId }
    }
    if (code === "missing-lunch") return { kind: "add-activity", label: "Add lunch", dayId }
    if (code === "missing-dinner") return { kind: "add-activity", label: "Add dinner", dayId }
  }

  const activityId = finding.activityIds?.[0]
  if (activityId) return { kind: "edit-activity", label: "Edit activity", dayId, activityId }
  return goToDay
}
