import { authenticate, headers } from "../auth";
import { parseExpenseAmount } from "@/app/expense-amount";
import { koreaDay } from "@/app/korea-day";

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const { supabase, user } = auth;
  const { start, end } = koreaDay();
  const { data, error } = await supabase
    .from("expenses")
    .select("id, amount_krw, created_at, title")
    .eq("user_id", user.id)
    .gte("created_at", new Date(start).toISOString())
    .lt("created_at", new Date(end).toISOString())
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (error) {
    return Response.json({ error: "Could not load expenses" }, { status: 502, headers });
  }

  return Response.json({ expenses: data }, { headers });
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const payload = await request.json().catch(() => null);
  const amount = typeof payload?.amount === "string" ? parseExpenseAmount(payload.amount) : null;
  const requestId = payload?.requestId;
  const inputTitle = payload?.title;
  if (inputTitle != null && (typeof inputTitle !== "string" || inputTitle.trim().length > 80)) {
    return Response.json({ error: "Invalid expense title" }, { status: 400, headers });
  }
  const title = inputTitle?.trim() || null;

  if (amount === null || typeof requestId !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) {
    return Response.json({ error: "Invalid expense" }, { status: 400, headers });
  }

  const { supabase, user } = auth;
  const { data, error } = await supabase
    .from("expenses")
    .insert({ user_id: user.id, amount_krw: amount, request_id: requestId, title })
    .select("id, amount_krw, created_at, title")
    .single();

  if (error?.code === "23505") {
    const { data: saved, error: lookupError } = await supabase
      .from("expenses")
      .select("id, amount_krw, created_at, title")
      .eq("user_id", user.id)
      .eq("request_id", requestId)
      .maybeSingle();

    if (saved && !lookupError) {
      return Response.json({ expense: saved }, { headers });
    }
  }

  if (error) {
    return Response.json({ error: "Could not save expense" }, { status: 502, headers });
  }

  return Response.json({ expense: data }, { status: 201, headers });
}
