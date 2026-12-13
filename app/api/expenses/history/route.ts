import { authenticate, headers } from "../auth";
import { koreaMonthKey, recentKoreaMonths } from "@/app/korea-day";

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const { supabase, user } = auth;
  const months = recentKoreaMonths();
  const monthKey = new URL(request.url).searchParams.get("month");
  const selected = months.find((month) => month.key === monthKey);

  if (monthKey !== null && !selected) {
    return Response.json({ error: "Invalid month" }, { status: 400, headers });
  }

  const start = selected?.start ?? months[months.length - 1].start;
  const end = selected?.end ?? months[0].end;
  const totals = new Map(months.map(({ key }) => [key, 0]));
  const expenses: { id: string; amount_krw: number; created_at: string }[] = [];
  const pageSize = 500;
  let cursor: string | undefined;

  while (true) {
    let query = supabase.from("expenses")
      .select("id, amount_krw, created_at")
      .eq("user_id", user.id)
      .gte("created_at", new Date(start).toISOString())
      .lt("created_at", new Date(end).toISOString())
      .order("id")
      .limit(pageSize);
    if (cursor) query = query.gt("id", cursor);

    const { data, error } = await query;
    if (error) return Response.json({ error: "Could not load expenses" }, { status: 502, headers });

    for (const row of data) {
      if (selected) {
        expenses.push(row);
      } else {
        const key = koreaMonthKey(Date.parse(row.created_at));
        totals.set(key, (totals.get(key) ?? 0) + row.amount_krw);
      }
    }
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].id;
  }

  if (selected) {
    expenses.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return Response.json({ expenses }, { headers });
  }

  return Response.json({ months: [...totals].map(([key, total]) => ({ key, total })) }, { headers });
}
