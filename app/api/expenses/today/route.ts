import { createClient } from "@supabase/supabase-js";
import { parseExpenseAmount } from "@/app/expense-amount";
import { koreaDay } from "@/app/korea-day";

const headers = { "Cache-Control": "private, no-store" };

async function authenticate(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];

  if (!token) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return Response.json({ error: "Supabase unavailable" }, { status: 503, headers });
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user?.email_confirmed_at || user.is_anonymous) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  return { supabase, user };
}

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const { supabase, user } = auth;
  const { start, end } = koreaDay();
  const { data, error } = await supabase
    .from("expenses")
    .select("id, amount_krw, created_at")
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

  if (amount === null || typeof requestId !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) {
    return Response.json({ error: "Invalid expense" }, { status: 400, headers });
  }

  const { supabase, user } = auth;
  const { data, error } = await supabase
    .from("expenses")
    .insert({ user_id: user.id, amount_krw: amount, request_id: requestId })
    .select("id, amount_krw, created_at")
    .single();

  if (error?.code === "23505") {
    const { data: saved, error: lookupError } = await supabase
      .from("expenses")
      .select("id, amount_krw, created_at")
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
