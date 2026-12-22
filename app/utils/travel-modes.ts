export type TravelMode = "driving" | "walking" | "transit" | "bicycling"

export const TRAVEL_MODES: { value: TravelMode; label: string; icon: string }[] = [
  { value: "driving", label: "Drive", icon: "lucide:car" },
  { value: "walking", label: "Walk", icon: "lucide:person-standing" },
  { value: "transit", label: "Transit", icon: "lucide:train" },
  { value: "bicycling", label: "Bike", icon: "lucide:bike" },
]
