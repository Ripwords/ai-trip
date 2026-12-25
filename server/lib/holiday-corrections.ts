/**
 * Where the holiday library is wrong, and what the official list says instead.
 * Only facts read from the linked source belong here. When there is no source,
 * leave the library alone and say so in the manual.
 *
 * A rule is the library's own text for a holiday, such as "1 Shawwal" or "12-25".
 */
export interface HolidayCorrection {
  country: string
  /** The library's region codes. Left out: the whole country. */
  regions?: readonly string[]
  /** Left out: every year. */
  years?: readonly number[]
  source: string
  /** Not a public holiday, or listed on the wrong day and added back below. */
  remove?: readonly string[]
  /** Listed this many days too early. */
  shift?: { rules: readonly string[]; days: number }
  /** Missing holidays, as a rule and an English name. */
  add?: readonly (readonly [rule: string, name: string])[]
  /** The official days off around a busy period in peak-periods.ts. */
  period?: { id: string; from: string; to: string }
}

const MY_2027 = "https://www.kabinet.gov.my/storage/2026/08/HKA_2027.pdf"
const JOHOR_2027 = "https://www.johor.gov.my/rakyat/cuti-umum-2-2"
const GOV_UK = "https://www.gov.uk/bank-holidays"
const CHINA_2026 =
  "https://en.bjhd.gov.cn/workinginhaidian/supportingservices/publicholidays/202512/t20251211_4797062.shtml"
const CHINA_2027 = "https://www.gov.cn/zhengce/content/202611/content_7085101.htm"

export const HOLIDAY_CORRECTIONS: readonly HolidayCorrection[] = [
  // ── Malaysia ───────────────────────────────────────────────────────
  {
    country: "MY",
    years: [2027],
    source: MY_2027,
    shift: {
      rules: [
        "27 Rajab",
        "1 Shawwal",
        "2 Shawwal",
        "9 Dhu al-Hijjah",
        "10 Dhu al-Hijjah",
        "11 Dhu al-Hijjah",
        "6 Safar",
        "12 Rabi al-awwal",
      ],
      days: 1,
    },
    add: [["2027-05-20", "Vesak Day"]],
  },
  {
    country: "MY",
    regions: ["01", "05", "07", "08", "10", "14", "16"],
    years: [2027],
    source: MY_2027,
    add: [["2027-01-22", "Thaipusam"]],
  },
  {
    // A holiday on a Sunday moves to the next day that isn't one already.
    country: "MY",
    regions: ["01"],
    years: [2027],
    source: JOHOR_2027,
    remove: ["substitutes chinese 01-0-02 if Sunday then next Monday"],
    add: [
      ["2027-02-09", "Chinese New Year (substitute day)"],
      ["2027-06-08", "Islamic New Year (substitute day)"],
      ["2027-07-12", "Hari Hol of Sultan Iskandar of Johor (substitute day)"],
      ["2027-08-16", "Birthday of Muhammad (Mawlid) (substitute day)"],
    ],
  },
  {
    country: "MY",
    regions: ["03"],
    years: [2026, 2027],
    source:
      "https://www2.kelantan.gov.my/images/Pekeliling/kelepasanAm/HariKelepasanAMKerajaanNegeriBagiTahun2026.pdf",
    remove: ["11-11", "11-12"],
    add: [
      ["09-29", "Sultan of Kelantan’s Birthday"],
      ["09-30", "Sultan of Kelantan’s Birthday"],
    ],
  },
  {
    country: "MY",
    regions: ["03"],
    years: [2027],
    source: MY_2027,
    add: [["2027-05-16", "Arafat Day"]],
  },
  {
    country: "MY",
    regions: ["04"],
    years: [2027],
    source: MY_2027,
    remove: ["1 Ramadan", "04-15"],
    add: [
      ["2027-02-20", "Declaration of Independence Day"],
      ["2027-03-12", "End of Ramadan (Eid al-Fitr)"],
    ],
  },
  {
    country: "MY",
    regions: ["09"],
    years: [2027],
    source: MY_2027,
    remove: ["07-17"],
    add: [["2027-05-17", "Raja of Perlis’s Birthday"]],
  },
  {
    country: "MY",
    regions: ["12"],
    years: [2027],
    source: MY_2027,
    remove: ["1st Saturday in October"],
    add: [["2027-03-30", "Sabah State Governor’s Birthday"]],
  },
  {
    country: "MY",
    regions: ["13"],
    years: [2026],
    source: "https://jtksm.mohr.gov.my/en/kalendar",
    remove: ["2026-11-08"],
  },

  // ── United Arab Emirates ───────────────────────────────────────────
  {
    country: "AE",
    source:
      "https://u.ae/en/information-and-services/public-holidays-and-religious-affairs/public-holidays",
    remove: ["27 Rajab", "1 Ramadan"],
    add: [
      ["9 Dhu al-Hijjah", "Arafat Day"],
      ["12-03", "National Day"],
    ],
  },

  // ── Everywhere else ────────────────────────────────────────────────
  {
    // The library has the names of these two the wrong way round.
    country: "GB",
    regions: ["SCT"],
    years: [2028],
    source: GOV_UK,
    remove: [
      "substitutes 01-01 if saturday then next tuesday",
      "substitutes 01-02 if sunday then next monday",
    ],
    add: [
      ["2028-01-03", "New Year’s Day (substitute day)"],
      ["2028-01-04", "January 2nd (substitute day)"],
    ],
  },
  {
    country: "US",
    years: [2028],
    source: "https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/",
    add: [["2028-11-10", "Veterans Day (substitute day)"]],
  },
  {
    country: "TH",
    years: [2027],
    source: "https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2569/EngPDF/25690175.pdf",
    add: [
      ["2027-02-21", "Makha Bucha"],
      ["2027-02-22", "Makha Bucha (substitute day)"],
      ["2027-05-20", "Vesak Day"],
      ["2027-07-18", "Asalha Puja"],
      ["2027-07-19", "Asalha Puja (substitute day)"],
      ["2027-10-25", "King Chulalongkorn Day (substitute day)"],
      ["2027-12-06", "King Bhumibol Adulyadej’s Birthday (substitute day)"],
    ],
  },
  {
    country: "IN",
    regions: ["DL"],
    years: [2026],
    source:
      "https://wcd.delhi.gov.in/sites/default/files/WCD/generic_multiple_files/holidays_list_2026_under_gnctd.pdf",
    add: [
      ["2026-03-04", "Holi"],
      ["2026-11-08", "Diwali"],
    ],
  },
  {
    country: "CN",
    years: [2026],
    source: CHINA_2026,
    add: [
      ["05-03", "Labour Day"],
      ["05-04", "Labour Day"],
      ["05-05", "Labour Day"],
    ],
    period: { id: "lunar-new-year", from: "2026-02-15", to: "2026-02-23" },
  },
  {
    country: "CN",
    years: [2027],
    source: CHINA_2027,
    add: [
      ["05-03", "Labour Day"],
      ["05-04", "Labour Day"],
      ["05-05", "Labour Day"],
    ],
    period: { id: "lunar-new-year", from: "2027-02-05", to: "2027-02-13" },
  },
  {
    // 3 May 2026 is a Sunday, so 6 May is a day off as well.
    country: "JP",
    years: [2026],
    source: "https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv",
    period: { id: "golden-week", from: "2026-04-29", to: "2026-05-06" },
  },
]

/**
 * Feasts that follow the moon, but which the library gives the same date every
 * year. That date was right once, so these are left out rather than shown wrong.
 */
export const FROZEN_FEASTS: Readonly<Record<string, ReadonlySet<string>>> = {
  BD: new Set(["05-19", "08-24", "10-08"]),
  IN: new Set(["01-05", "04-30", "05-09", "10-07", "11-08"]),
  LK: new Set([
    "01-03",
    "02-01",
    "02-15",
    "03-02",
    "03-21",
    "04-01",
    "05-02",
    "05-28",
    "05-30",
    "06-29",
    "07-29",
    "08-26",
    "08-27",
    "09-26",
    "10-25",
    "11-08",
    "11-24",
    "12-23",
  ]),
}

export function correctionsFor(
  country: string,
  region: string | null,
  year: number,
): HolidayCorrection[] {
  return HOLIDAY_CORRECTIONS.filter(
    (c) =>
      c.country === country &&
      (!c.years || c.years.includes(year)) &&
      (!c.regions || (region !== null && c.regions.includes(region))),
  )
}
