import { eq } from "drizzle-orm"
import { db as defaultDb } from "../db"
import { flights } from "../db/schema"
import {
  lookupFlightLegs,
  FLIGHT_LOOKUP_SCHEMA_VERSION,
  type FlightLookupResult,
} from "./flight-api"
import { pickLeg } from "./flight-legs"
import { parseFlightyCsv, type ParsedFlightyRow } from "./flighty-import"
import { lookupIcaoToIata } from "./icao-to-iata-lookup"

// Applies an ICAO→IATA map (from Wikidata) to a parsed row. The map is built
// once per import — see callers below. Unknown / non-ICAO airline codes pass
// through unchanged. Storing the IATA form means manual entries (which use
// IATA) dedupe against Flighty imports (which use ICAO).
function applyIataMap(row: ParsedFlightyRow, icaoToIata: Map<string, string>): ParsedFlightyRow {
  const iata = icaoToIata.get(row.airline.toUpperCase())
  if (!iata || iata === row.airline) return row
  const flightNumber = row.flightNumber.startsWith(row.airline)
    ? iata + row.flightNumber.slice(row.airline.length)
    : row.flightNumber
  return { ...row, airline: iata, flightNumber }
}

function uniqueIcaoCodes(rows: ParsedFlightyRow[], existing: ExistingFlightKey[]): string[] {
  const out = new Set<string>()
  for (const row of rows) {
    if (/^[A-Z]{3}$/.test(row.airline)) out.add(row.airline)
  }
  for (const row of existing) {
    const icao = extractIcaoPrefix(row.flightNumber)
    if (icao) out.add(icao)
  }
  return [...out]
}

type DbHandle = typeof defaultDb

const PREVIEW_LIMIT = 20

export interface PreviewRow {
  line: number
  flightDate: string
  flightNumber: string
  departureAirport: string
  arrivalAirport: string
}

export interface PreviewResult {
  totalRows: number
  importableCount: number
  duplicateCount: number
  invalidCount: number
  preview: PreviewRow[]
  issues: { line: number; reason: string }[]
}

export interface CommitResult {
  imported: number
  skipped: number
  failed: number
  issues: { line: number; reason: string }[]
}

interface ExistingFlightKey {
  flightNumber: string
  flightDate: string
}

async function loadExistingFlightKeys(db: DbHandle, userId: string): Promise<ExistingFlightKey[]> {
  return db.query.flights.findMany({
    where: eq(flights.userId, userId),
    columns: { flightNumber: true, flightDate: true },
  })
}

function pairKey(row: { flightNumber: string; flightDate: string }): string {
  return `${row.flightNumber}|${row.flightDate}`
}

function extractIcaoPrefix(flightNumber: string): string | null {
  const m = flightNumber.match(/^([A-Z]{3})\d/)
  return m?.[1] ?? null
}

// Build a dedupe set that recognises BOTH the stored form and the converted
// IATA form of every existing row. This way an ICAO-stored row from a prior
// (pre-conversion) import still dedupes against a re-import that now stores
// the IATA equivalent. Without this, the same flight would be imported twice
// after we shipped the Wikidata canonicalization.
function buildDedupeSet(
  existing: ExistingFlightKey[],
  icaoToIata: Map<string, string>,
): Set<string> {
  const set = new Set<string>()
  for (const row of existing) {
    set.add(pairKey(row))
    const icao = extractIcaoPrefix(row.flightNumber)
    if (!icao) continue
    const iata = icaoToIata.get(icao)
    if (!iata || iata === icao) continue
    const converted = iata + row.flightNumber.slice(icao.length)
    set.add(`${converted}|${row.flightDate}`)
  }
  return set
}

// Visible for tests. Pure: builds the row to insert by merging the parsed CSV
// row with an optional lookup result. API fields win when non-null; CSV fills
// nulls and unenriched fields.
export function buildInsertRow(
  row: ParsedFlightyRow,
  looked: FlightLookupResult | null,
  userId: string,
) {
  if (looked) {
    return {
      userId,
      flightNumber: row.flightNumber,
      flightDate: row.flightDate,
      tripId: null as string | null,
      airline: looked.airline ?? row.airline,
      departureAirport: looked.departureAirport ?? row.departureAirport,
      arrivalAirport: looked.arrivalAirport ?? row.arrivalAirport,
      scheduledDepartureTime: looked.scheduledDepartureTime ?? row.scheduledDepartureTime,
      actualDepartureTime: looked.actualDepartureTime ?? row.actualDepartureTime,
      scheduledArrivalTime: looked.scheduledArrivalTime ?? row.scheduledArrivalTime,
      actualArrivalTime: looked.actualArrivalTime ?? row.actualArrivalTime,
      terminal: looked.terminal ?? row.terminal,
      gate: looked.gate ?? row.gate,
      status: looked.status ?? row.status,
      rawApiResponse: looked.rawApiResponse,
      apiLastFetchedAt: new Date(),
      lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
    }
  }
  return {
    userId,
    flightNumber: row.flightNumber,
    flightDate: row.flightDate,
    tripId: null as string | null,
    airline: row.airline,
    departureAirport: row.departureAirport,
    arrivalAirport: row.arrivalAirport,
    scheduledDepartureTime: row.scheduledDepartureTime,
    actualDepartureTime: row.actualDepartureTime,
    scheduledArrivalTime: row.scheduledArrivalTime,
    actualArrivalTime: row.actualArrivalTime,
    terminal: row.terminal,
    gate: row.gate,
    status: row.status,
    rawApiResponse: null as Record<string, unknown> | null,
    apiLastFetchedAt: null as Date | null,
    lookupSchemaVersion: FLIGHT_LOOKUP_SCHEMA_VERSION,
  }
}

/**
 * Previews importable rows from a Flighty CSV without writing to the database.
 *
 * Parses the CSV, deduplicates against existing flights for `userId`, and
 * returns a summary with the first {@link PREVIEW_LIMIT} importable rows.
 * Throws `FlightyImportError` if the CSV is structurally invalid.
 */
export async function previewImport(
  csv: string,
  userId: string,
  db: DbHandle = defaultDb,
  now: Date = new Date(),
  icaoToIata?: Map<string, string>,
): Promise<PreviewResult> {
  const parsed = parseFlightyCsv(csv, now)
  // Load existing rows first; their stored airline codes may also need
  // conversion (older rows imported before the Wikidata canonicalization was
  // wired up). One Wikidata batch covers both sides.
  const existing = await loadExistingFlightKeys(db, userId)
  const conversions = icaoToIata ?? (await lookupIcaoToIata(uniqueIcaoCodes(parsed.rows, existing)))
  const dedupe = buildDedupeSet(existing, conversions)

  let duplicateCount = 0
  const importable: ParsedFlightyRow[] = []
  for (const raw of parsed.rows) {
    const row = applyIataMap(raw, conversions)
    if (dedupe.has(pairKey(row))) {
      duplicateCount++
      continue
    }
    importable.push(row)
  }
  importable.sort((a, b) => a.flightDate.localeCompare(b.flightDate))

  return {
    totalRows: parsed.rows.length + parsed.errors.length,
    importableCount: importable.length,
    duplicateCount,
    invalidCount: parsed.errors.length,
    preview: importable.slice(0, PREVIEW_LIMIT).map((r) => ({
      line: r.line,
      flightDate: r.flightDate,
      flightNumber: r.flightNumber,
      departureAirport: r.departureAirport,
      arrivalAirport: r.arrivalAirport,
    })),
    issues: parsed.errors,
  }
}

/**
 * Commits importable rows from a Flighty CSV.
 *
 * The `now` parameter classifies past vs. future rows for the hybrid sourcing
 * rule: rows with `flightDate >= now.toISOString().slice(0,10)` attempt a
 * `lookupFlightLegs` enrichment, taking the leg that departs from the row's airport. Callers should generally pass `new Date()` (the
 * default). Note the UTC-date boundary: at hours surrounding midnight UTC,
 * a row may be classified differently than the user's local "today".
 */
export async function commitImport(
  csv: string,
  userId: string,
  db: DbHandle = defaultDb,
  now: Date = new Date(),
  icaoToIata?: Map<string, string>,
): Promise<CommitResult> {
  const parsed = parseFlightyCsv(csv, now)
  const existing = await loadExistingFlightKeys(db, userId)
  const conversions = icaoToIata ?? (await lookupIcaoToIata(uniqueIcaoCodes(parsed.rows, existing)))
  const dedupe = buildDedupeSet(existing, conversions)
  const todayIso = now.toISOString().slice(0, 10)
  const issues: { line: number; reason: string }[] = [...parsed.errors]

  let imported = 0
  let skipped = 0
  let failed = 0

  for (const raw of parsed.rows) {
    const row = applyIataMap(raw, conversions)
    if (dedupe.has(pairKey(row))) {
      skipped++
      continue
    }
    const looked =
      row.flightDate >= todayIso
        ? pickLeg(await lookupFlightLegs(row.flightNumber, row.flightDate), row.departureAirport)
        : null
    const insertRow = buildInsertRow(row, looked, userId)
    try {
      await db.insert(flights).values(insertRow).returning()
      imported++
      dedupe.add(pairKey(row))
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      if (/unique|duplicate/i.test(message)) {
        skipped++
      } else {
        failed++
        issues.push({ line: row.line, reason: message })
      }
    }
  }

  return { imported, skipped, failed, issues }
}
