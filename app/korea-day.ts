const DAY_MS = 24 * 60 * 60 * 1000;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

export function koreaDay(now = Date.now()) {
  const start =
    Math.floor((now + SEOUL_OFFSET_MS) / DAY_MS) * DAY_MS - SEOUL_OFFSET_MS;

  return { start, end: start + DAY_MS };
}

export function koreaDateKey(timestamp: number) {
  return new Date(timestamp + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

export function recentKoreaMonths(now = Date.now()) {
  const seoul = new Date(now + SEOUL_OFFSET_MS);
  const year = seoul.getUTCFullYear();
  const month = seoul.getUTCMonth();

  return Array.from({ length: 12 }, (_, index) => {
    const start = Date.UTC(year, month - index, 1) - SEOUL_OFFSET_MS;
    const end = Date.UTC(year, month - index + 1, 1) - SEOUL_OFFSET_MS;
    return { key: koreaDateKey(start).slice(0, 7), start, end };
  });
}

export function isCalendarMonth(value: string) {
  return /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
