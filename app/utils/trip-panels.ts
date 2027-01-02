/** The AI button and the sheets, which can be wanted from any tab. */
export function loadTripPanels() {
  return Promise.allSettled([
    import("../components/AiDock.vue"),
    import("../components/TripSettingsSheet.vue"),
    import("../components/GenerateSheet.vue"),
    import("../components/EditActivityModal.vue"),
    import("../components/AddActivityModal.vue"),
    import("../components/ShareTripSheet.vue"),
  ])
}

/**
 * The service worker keeps only files that were asked for, so a tab nobody had
 * opened would fail offline. Asking for every tab once the page is idle keeps
 * them all. One that fails here is asked for again when it is shown.
 */
export function loadTripTabs() {
  return Promise.allSettled([
    import("../components/TripMap.vue"),
    import("../components/TripOverview.vue"),
    import("../components/ItineraryReviewPanel.vue"),
    import("../components/TripNotesPanel.vue"),
    import("../components/ChecklistPanel.vue"),
    import("../components/ExpenseTracker.vue"),
    import("../components/ReservationTracker.vue"),
    import("../components/TripMembers.vue"),
    import("../components/TripActivityLog.vue"),
    import("../components/AddFlightForm.vue"),
    import("../components/FlightCard.vue"),
    import("../components/LayoverCard.vue"),
  ])
}
