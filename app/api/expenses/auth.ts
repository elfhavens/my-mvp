import { createClient } from "@supabase/supabase-js";

export const headers = { "Cache-Control": "private, no-store" };

export async function authenticate(request: Request) {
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
