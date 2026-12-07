/** What Settings knows about a user's calendar subscription. */
export type CalendarFeedStatus = { enabled: false } | { enabled: true; url: string }
