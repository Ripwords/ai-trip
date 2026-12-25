interface Temperatures {
  date: string
  tempMin: number
  tempMax: number
}

export type DayWeather = Temperatures &
  (
    | { kind: "forecast"; weatherCode: number | null; rainChance: number | null }
    | { kind: "actual"; weatherCode: number | null }
    | { kind: "typical"; wetFraction: number }
  )
