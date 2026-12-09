export function parseExpenseAmount(value: string) {
  const normalized = value.trim();

  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(normalized)) return null;

  const amount = Number(normalized.replaceAll(",", ""));
  return Number.isInteger(amount) && amount >= 1 && amount <= 999_999_999
    ? amount
    : null;
}
