"use client";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { parseExpenseAmount } from "./expense-amount";
import { koreaDay } from "./korea-day";

type Expense = {
  id: string;
  amount_krw: number;
  created_at: string;
};

type SaveRequest = {
  amount: string;
  requestId: string;
  userId: string;
};

type TodayList =
  | { status: "loading" | "error" }
  | { status: "ready"; expenses: Expense[] };

const amountFormat = new Intl.NumberFormat("ko-KR");
const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeZone: "Asia/Seoul",
});

let supabase: SupabaseClient | undefined;
function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) throw new Error("Supabase environment is missing");

  return (supabase ??= createClient(url, key));
}

export default function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [today, setToday] = useState<TodayList>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [amount, setAmount] = useState("");
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "waiting" | "invalid" | "saving" | "retrying" | "saved" | "error"
  >("idle");
  const pendingSave = useRef<SaveRequest | null>(null);
  const saveInFlight = useRef<SaveRequest | null>(null);
  const currentUser = useRef<string | undefined>(undefined);
  const accessToken = session?.access_token;
  const userId = session?.user.id;

  const saveExpense = useCallback(async (draft: SaveRequest, token: string, retry = false) => {
    if (saveInFlight.current || currentUser.current !== draft.userId) return;

    saveInFlight.current = draft;
    pendingSave.current = draft;
    setSaveStatus(retry ? "retrying" : "saving");

    try {
      const response = await fetch("/api/expenses/today", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ amount: draft.amount, requestId: draft.requestId }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error("Could not save expense");

      const { expense }: { expense: Expense } = await response.json();
      if (pendingSave.current !== draft) return;

      const { start, end } = koreaDay();
      const createdAt = Date.parse(expense.created_at);

      if (createdAt >= start && createdAt < end) {
        setToday((current) => {
          const expenses = current.status === "ready" ? current.expenses : [];
          return {
            status: "ready",
            expenses: [expense, ...expenses.filter(
              (row) => row.id !== expense.id && Date.parse(row.created_at) >= start,
            )].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
          };
        });
      }
      pendingSave.current = null;
      setAttempt((previous) => previous + 1);
      setAmount("");
      setSaveStatus("saved");
    } catch {
      if (pendingSave.current === draft) setSaveStatus("error");
    } finally {
      if (saveInFlight.current === draft) saveInFlight.current = null;
    }
  }, []);

  useEffect(() => {
    if (saveStatus !== "waiting") return;

    const timer = window.setTimeout(() => {
      if (parseExpenseAmount(amount) === null) {
        setSaveStatus("invalid");
        return;
      }
      if (!accessToken || !userId) return;
      void saveExpense({ amount, requestId: crypto.randomUUID(), userId }, accessToken);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [accessToken, amount, saveExpense, saveStatus, userId]);

  useEffect(() => {
    try {
      const { data: { subscription } } = getSupabase().auth.onAuthStateChange(
        (_event, current) => {
          const user = current?.user;
          const verified = user?.email_confirmed_at && !user.is_anonymous ? current : null;
          const nextUser = verified?.user.id;
          if (currentUser.current && currentUser.current !== nextUser) {
            pendingSave.current = null;
            saveInFlight.current = null;
            setAmount("");
            setSaveStatus("idle");
            setToday({ status: "loading" });
          }
          currentUser.current = nextUser;
          setSession(verified);
        },
      );
      return () => subscription.unsubscribe();
    } catch {
      const timer = window.setTimeout(() => {
        setAuthError("로그인 연결을 준비하지 못했습니다.");
        setSession(null);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    setBusy(true);
    setAuthError("");
    try {
      const { error } = await getSupabase().auth.signInWithOtp({ email: address });
      if (error) throw error;
      setSentTo(address);
    } catch {
      setAuthError("코드를 보내지 못했습니다. 이메일 주소를 확인하고 잠시 후 다시 시도하세요.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setAuthError("");
    try {
      const { data, error } = await getSupabase().auth.verifyOtp({
        email: sentTo,
        token: code.trim(),
        type: "email",
      });
      if (error || !data.session?.user.email_confirmed_at || data.session.user.is_anonymous) {
        throw error ?? new Error("Email session unavailable");
      }
      setCode("");
      setSentTo("");
    } catch {
      setAuthError("코드가 올바르지 않거나 만료되었습니다. 확인 후 다시 시도하세요.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!accessToken) return;
    let request: AbortController | undefined;
    let timer: number;
    let loadedDay = koreaDay().start;

    async function loadToday() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      loadedDay = koreaDay().start;
      setToday((current) => current.status === "ready" ? current : { status: "loading" });

      try {
        const response = await fetch("/api/expenses/today", {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) throw new Error("Could not load expenses");
        const { expenses }: { expenses: Expense[] } = await response.json();
        if (!controller.signal.aborted) setToday({ status: "ready", expenses });
      } catch {
        if (!controller.signal.aborted) setToday({ status: "error" });
      }
    }

    function refreshAtMidnight() {
      window.clearTimeout(timer);
      const now = Date.now();
      const { start, end } = koreaDay(now);
      if (loadedDay !== start) {
        setToday({ status: "loading" });
        void loadToday();
      }
      timer = window.setTimeout(refreshAtMidnight, end - now);
    }

    void loadToday();
    refreshAtMidnight();
    document.addEventListener("visibilitychange", refreshAtMidnight);

    return () => {
      request?.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshAtMidnight);
    };
  }, [accessToken, attempt]);

  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 py-8">
      <h1 className="text-2xl font-bold">소비 기록</h1>
      <div className="space-y-2">
        <label htmlFor="amount" className="block font-medium">금액 (원)</label>
        <input
          id="amount"
          inputMode="numeric"
          value={amount}
          readOnly={saveStatus === "saving" || saveStatus === "retrying" || saveStatus === "error"}
          aria-invalid={saveStatus === "invalid"}
          aria-describedby="amount-status"
          onChange={(event) => {
            const value = event.target.value;
            setAmount(value);
            setSaveStatus(value.trim() ? "waiting" : "idle");
          }}
          className="w-full rounded border border-current px-3 py-2"
        />
        <p id="amount-status" role="status" className="text-sm">
          {saveStatus === "idle" && "입력을 멈추면 자동 저장됩니다."}
          {saveStatus === "waiting" && (accessToken ? "자동 저장 대기 중…" : "로그인하면 입력한 금액을 저장합니다.")}
          {saveStatus === "invalid" && "1원부터 999,999,999원까지 정수로 입력하세요."}
          {saveStatus === "saving" && "저장 중…"}
          {saveStatus === "retrying" && "다시 저장하는 중…"}
          {saveStatus === "saved" && "저장했습니다."}
          {saveStatus === "error" && "저장을 확인하지 못했습니다. 입력한 금액은 남겨뒀습니다."}
        </p>
        {saveStatus === "error" && (
          <button
            type="button"
            disabled={!accessToken}
            onClick={() => {
              const draft = pendingSave.current;
              if (draft && accessToken) void saveExpense(draft, accessToken, true);
            }}
            className="rounded border px-3 py-1 disabled:opacity-50"
          >
            다시 시도
          </button>
        )}
      </div>
      {session === undefined && <p role="status">로그인 상태를 확인하는 중입니다.</p>}
      {session === null && (
        <section aria-labelledby="login-title" className="space-y-3">
          <h2 id="login-title" className="text-lg font-semibold">이메일 로그인</h2>
          {sentTo ? (
            <form onSubmit={verifyCode} className="space-y-2">
              <p>{sentTo}로 보낸 코드를 입력하세요.</p>
              <label htmlFor="code" className="block font-medium">인증 코드</label>
              <input
                id="code" inputMode="numeric" autoComplete="one-time-code" required
                value={code} onChange={(event) => setCode(event.target.value)}
                className="w-full rounded border border-current px-3 py-2"
              />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className="rounded border px-3 py-1 disabled:opacity-50">
                  {busy ? "확인 중…" : "코드 확인"}
                </button>
                <button type="button" disabled={busy} className="rounded border px-3 py-1 disabled:opacity-50"
                  onClick={() => { setSentTo(""); setCode(""); setAuthError(""); }}
                >
                  이메일 다시 입력
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={sendCode} className="space-y-2">
              <label htmlFor="email" className="block font-medium">이메일</label>
              <input
                id="email" type="email" autoComplete="email" required
                value={email} onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded border border-current px-3 py-2"
              />
              <button type="submit" disabled={busy} className="rounded border px-3 py-1 disabled:opacity-50">
                {busy ? "보내는 중…" : "인증 코드 보내기"}
              </button>
            </form>
          )}
          {authError && <p role="alert">{authError}</p>}
        </section>
      )}
      {session && (
        <section aria-labelledby="today-title" className="space-y-3">
          <h2 id="today-title" className="text-lg font-semibold">오늘 지출</h2>
          <div aria-live="polite">
            {today.status === "loading" && <p>오늘 기록을 불러오는 중입니다.</p>}
            {today.status === "error" && (
              <div className="space-y-2">
                <p>오늘 기록을 불러오지 못했습니다.</p>
                <button type="button" onClick={() => setAttempt(attempt + 1)} className="rounded border px-3 py-1">
                  다시 불러오기
                </button>
              </div>
            )}
            {today.status === "ready" && (
              today.expenses.length === 0 ? <p>오늘 기록이 없습니다.</p> : (
                <ul className="divide-y">
                  {today.expenses.map((expense) => (
                    <li key={expense.id} className="flex justify-between gap-4 py-2">
                      <span>{amountFormat.format(expense.amount_krw)}원</span>
                      <time dateTime={expense.created_at}>{dateFormat.format(new Date(expense.created_at))}</time>
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        </section>
      )}
    </main>
  );
}
