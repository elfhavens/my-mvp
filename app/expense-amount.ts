export function formatExpenseInput(value: string, cursor: number) {
  if (!/^[0-9,]*$/.test(value)) return { value, cursor };

  const digits = value.replaceAll(",", "");
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const digitsBeforeCursor = value.slice(0, cursor).replaceAll(",", "").length;
  let formattedCursor = 0;
  let digitsSeen = 0;

  while (digitsSeen < digitsBeforeCursor && formattedCursor < formatted.length) {
    if (formatted[formattedCursor] !== ",") digitsSeen += 1;
    formattedCursor += 1;
  }

  return { value: formatted, cursor: formattedCursor };
}

export function parseExpenseAmount(value: string) {
  const normalized = value.trim();

  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(normalized)) return null;

  const amount = Number(normalized.replaceAll(",", ""));
  return Number.isInteger(amount) && amount >= 1 && amount <= 999_999_999
    ? amount
    : null;
}
