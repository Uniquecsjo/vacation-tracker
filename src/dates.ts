const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type YMD = { year: number; month: number; day: number };

export function formatLong(date: YMD): string {
  const month = MONTHS_SHORT[date.month - 1] ?? "";
  return `${month} ${date.day}, ${date.year}`;
}

export function serialToMDY(serial: number): string {
  // 25569 is Excel's serial for 1970-01-01, including the fake 1900 leap day.
  const date = new Date(Math.round(serial - 25569) * 86400000);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}/${date.getUTCFullYear()}`;
}

export function parseMDY(value: string): YMD | null {
  const text = value.trim();
  let match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (match) {
    let year = Number(match[3]);
    if (year < 100) year += 2000;
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return { year, month, day };
  }
  match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return { year, month, day };
  }
  return null;
}

function maybeSerial(value: string): string {
  if (!/^\d{5}(\.\d+)?$/.test(value.trim())) return value.trim();
  const serial = Number(value);
  if (serial < 20000 || serial > 80000) return value.trim();
  return serialToMDY(serial);
}

export function displayFullDate(raw: string): string {
  const text = maybeSerial(raw);
  const parsed = parseMDY(text);
  if (!parsed) return text;
  return formatLong(parsed);
}

export function displayHireDate(raw: string, hireMonth: string): string {
  const text = maybeSerial(raw);
  const parsed = parseMDY(text);
  if (parsed) return formatLong(parsed);
  const monthYear = text.match(/^([A-Za-z]+)\s+(\d{4})\b/);
  if (monthYear) {
    const month = MONTHS.find((name) => name.toLowerCase() === monthYear[1].toLowerCase());
    if (month) return `${month} ${monthYear[2]}`;
  }
  if (hireMonth.trim()) return hireMonth.trim();
  if (text) return text;
  return "Not on file";
}

export function displayYear(startRaw: string, endRaw: string): string {
  const start = displayFullDate(startRaw);
  const end = displayFullDate(endRaw);
  if (!start && !end) return "Not on file";
  if (!start) return end;
  if (!end) return start;
  return `${start} – ${end}`;
}

export function displayPayDate(raw: string): string {
  const text = raw.trim();
  if (!text) return "Not written";
  const serial = maybeSerial(text);
  const parsed = parseMDY(serial);
  if (parsed && serial !== text.trim()) return formatLong(parsed);
  if (parsed && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(text)) return formatLong(parsed);
  if (parsed && /^\d{4}-\d{1,2}-\d{1,2}$/.test(text)) return formatLong(parsed);
  return text;
}

export function dateSortKey(raw: string): string {
  const parsed = parseMDY(maybeSerial(raw));
  if (!parsed) return "9999-99-99";
  const month = String(parsed.month).padStart(2, "0");
  const day = String(parsed.day).padStart(2, "0");
  return `${parsed.year}-${month}-${day}`;
}

export function formatUpdated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}
