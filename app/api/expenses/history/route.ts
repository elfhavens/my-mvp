import type { Expense } from "@/app/expense-table";
import { authenticate, headers } from "../auth";
import { isCalendarMonth, koreaDateKey, recentKoreaMonths } from "@/app/korea-day";

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const { supabase, user } = auth;
  const months = recentKoreaMonths();
  const params = new URL(request.url).searchParams;
  const monthKey = params.get("month");
  const year = params.get("year");
  if (year !== null && (!/^(?!0000)\d{4}$/.test(year) || monthKey !== null)) {
    return Response.json({ error: "Invalid year" }, { status: 400, headers });
  }
  if (monthKey !== null && !isCalendarMonth(monthKey)) {
    return Response.json({ error: "Invalid month" }, { status: 400, headers });
  }

  const start = monthKey ? `${monthKey}-01` : year ? `${year}-01-01` : koreaDateKey(months[months.length - 1].start);
  const lastDay = monthKey ? new Date(`${start}T00:00:00Z`) : null;
  if (lastDay) lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  const keys = year
    ? Array.from({ length: 12 }, (_, index) => `${year}-${String(12 - index).padStart(2, "0")}`)
    : months.map(({ key }) => key);
  const totals = new Map(keys.map((key) => [key, 0]));
  const inclusiveEnd = lastDay?.toISOString().slice(0, 10) ?? (year ? `${year}-12-31` : null);
  const expenses: (Expense & { created_at: string })[] = [];
  const pageSize = 500;
  let cursor: string | undefined;

  while (true) {
    let query = supabase.from("expenses")
      .select("id, amount_krw, created_at, title, spent_on")
      .eq("user_id", user.id)
      .gte("spent_on", start)
      .order("id")
      .limit(pageSize);
    query = inclusiveEnd ? query.lte("spent_on", inclusiveEnd) : query.lt("spent_on", koreaDateKey(months[0].end));
    if (cursor) query = query.gt("id", cursor);

    const { data, error } = await query;
    if (error) return Response.json({ error: "Could not load expenses" }, { status: 502, headers });

    for (const row of data) {
      if (monthKey) {
        expenses.push(row);
      } else {
        const key = row.spent_on.slice(0, 7);
        totals.set(key, (totals.get(key) ?? 0) + row.amount_krw);
      }
    }
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].id;
  }

  if (monthKey) {
    expenses.sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at));
    return Response.json({
      expenses: expenses.map(({ id, title, spent_on, amount_krw }) => ({
        id, title, spent_on, amount_krw,
      })),
    }, { headers });
  }

  return Response.json({ months: [...totals].map(([key, total]) => ({ key, total })) }, { headers });
}
