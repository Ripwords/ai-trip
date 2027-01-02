import type { GuestLevel } from "#shared/utils/guest-access"

export interface TripActivity {
  id: string
  name: string
  type: string
  description: string | null
  lat: number | null
  lng: number | null
  address: string | null
  rating: string | null
  priceLevel: number | null
  suggestedTime: string | null
  estimatedDurationMinutes: number | null
  costEstimate: string | null
  notes: string | null
  actualCost: string | null
  photos: string[] | null
  openingHours: string[] | null
  tags: string[] | null
  placeId: string | null
  sortOrder: number
  source: "user" | "ai" | null
  /** Pinned: AI cannot move or remove it. */
  locked: boolean
}

export interface TripTravelSegment {
  fromActivityId: string
  toActivityId?: string | null
  durationSeconds?: number | null
  distanceMeters?: number | null
  mode?: "driving" | "walking" | "transit" | "bicycling"
  durationText: string | null
  distanceText: string | null
}

export interface TripDay {
  id: string
  dayNumber: number
  date: string
  notes: string | null
  accommodationName: string | null
  accommodationAddress: string | null
  accommodationLat: number | null
  accommodationLng: number | null
  accommodationPlaceId: string | null
  activities: TripActivity[]
  travelSegments: TripTravelSegment[]
}

export interface TripResponse {
  id: string
  destination: string
  name: string | null
  countryCode: string | null
  startDate: string
  endDate: string
  status: "upcoming" | "ongoing" | "completed" | "cancelled"
  budget: string | null
  currencyCode: string
  tripNotes: string | null
  shareToken: string | null
  /** When the public link stops working (ISO); past it, the trip is not shared. */
  shareExpiresAt?: string | null
  /** Copied from someone else's shared link; the source is never named. */
  copiedFromShared?: boolean
  preferences: {
    budget?: string
    pace?: string
    interests?: string[]
    travelStyle?: string[]
    transportMode?: "driving" | "walking" | "transit" | "bicycling"
    /** Optional headcount. Unset means "let the AI work it out and say so". */
    partySize?: number | null
    /** Diet, access and other needs no suggestion may break. */
    mustRespect?: string | null
  } | null
  days: TripDay[]
  _role: string
  /** What a guest may do here. Null for members. */
  _guest: GuestLevel | null
}
