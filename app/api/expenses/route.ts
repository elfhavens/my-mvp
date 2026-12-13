import { authenticate, headers } from "./auth";
import { koreaDateKey, recentKoreaMonths } from "@/app/korea-day";

function isExpenseId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

function editFields(field: unknown, value: unknown) {
  if (typeof value !== "string") return null;

  if (field === "title") {
    const title = value.trim();
    return title.length <= 80 ? { title: title || null } : null;
  }

  if (field === "spent_on" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const timestamp = Date.parse(value);
    const months = recentKoreaMonths();
    const earliest = koreaDateKey(months[months.length - 1].start);
    if (Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value &&
        value >= earliest && value <= koreaDateKey(Date.now())) {
      return { spent_on: value };
    }
  }
  return null;
}

export async function PATCH(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const payload = await request.json().catch(() => null);
  const fields = editFields(payload?.field, payload?.value);
  if (!isExpenseId(payload?.id) || !fields) {
    return Response.json({ error: "Invalid edit" }, { status: 400, headers });
  }

  const { data, error } = await auth.supabase.from("expenses")
    .update(fields)
    .eq("id", payload.id)
    .eq("user_id", auth.user.id)
    .select("id")
    .maybeSingle();

  if (error) return Response.json({ error: "Could not update expense" }, { status: 502, headers });
  if (!data) return Response.json({ error: "Expense not found" }, { status: 404, headers });
  return new Response(null, { status: 204, headers });
}

export async function DELETE(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const payload = await request.json().catch(() => null);
  const ids = payload?.ids;
  if (!Array.isArray(ids) || !ids.length || !ids.every(isExpenseId)) {
    return Response.json({ error: "Invalid selection" }, { status: 400, headers });
  }

  const { error } = await auth.supabase.rpc("delete_selected_expenses", { expense_ids: [...new Set(ids)] });
  if (error) return Response.json({ error: "Could not delete expenses" }, { status: 502, headers });
  return new Response(null, { status: 204, headers });
}
