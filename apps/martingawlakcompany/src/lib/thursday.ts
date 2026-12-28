/**
 * Sunrise City Time Machine runs every Thursday at Guadalajara's, Fort Pierce.
 * /timetravelers/ always sells the next night: a Thursday's sales stay open
 * until 1:30 AM Friday, Fort Pierce time, then roll over to the next Thursday.
 * The same rule is inlined in bandturo.com/timetravelers/ (that repo: src/weekly.ts and the page); keep them alike.
 */
const ZONE = "America/New_York";
const CUTOFF_MINUTES = 90; // 1:30 AM Friday
const FIRST = "2027-01-07"; // the first night: nothing earlier is sold

/** Nights when the cover is a concert's ticket: entry is not sold here, only potions. Same dates as bandturo.com (src/weekly.ts). */
export const CONCERT_NIGHTS = ["2027-02-18", "2027-05-06"];

/** The Thursday being sold at `now`, as YYYY-MM-DD in Fort Pierce. */
export function nightOf(now: Date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  let ahead = (4 - dow + 7) % 7; // days until Thursday (0 on Thursday)
  if (dow === 5 && minutes < CUTOFF_MINUTES) ahead = -1; // Thursday night, still going
  const day = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + ahead));
  const night = day.toISOString().slice(0, 10);
  return night < FIRST ? FIRST : night;
}

/** "Thu, Jan 7" for a YYYY-MM-DD night. */
export function nightLabel(night: string): string {
  return new Date(night + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}
