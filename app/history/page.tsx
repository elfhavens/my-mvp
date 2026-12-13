"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { amountFormat, ExpenseTable, type Expense } from "../expense-table";
import { getSupabase } from "../supabase-browser";

type Month = { key: string; total: number };
type History = { months: Month[]; selected: string; expenses: Expense[] };

function monthLabel(key: string) {
  const [year, month] = key.split("-");
  return `${year}년 ${Number(month)}월`;
}

async function loadHistory<T>(token: string, signal: AbortSignal, params?: { month: string } | { year: string }) {
  const query = params ? `?${new URLSearchParams(params)}` : "";
  const response = await fetch(`/api/expenses/history${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Could not load history");
  return response.json() as Promise<T>;
}

function MonthCards({ label, months, selected, onSelect }: {
  label: string;
  months: Month[];
  selected?: string;
  onSelect: (month: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4" aria-label={label}>
      {months.map((month) => (
        <button key={month.key} type="button" aria-pressed={selected === month.key}
          onClick={() => onSelect(month.key)}
          className="space-y-1 rounded border p-3 text-left aria-pressed:border-blue-600 aria-pressed:bg-blue-50 dark:aria-pressed:bg-blue-950">
          <span className="block text-sm">{monthLabel(month.key)}</span>
          <strong className="block tabular-nums">{amountFormat.format(month.total)}원</strong>
        </button>
      ))}
    </div>
  );
}

function YearCards({ year, token, attempt, selected, onSelect }: {
  year: number;
  token: string;
  attempt: number;
  selected?: string;
  onSelect: (month: string) => void;
}) {
  const [months, setMonths] = useState<Month[]>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory<{ months: Month[] }>(token, controller.signal, { year: String(year).padStart(4, "0") })
      .then(({ months }) => {
        if (!controller.signal.aborted) {
          setMonths(months);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [year, token, attempt, retry]);

  return (
    <section aria-label={`${year}년 월별 지출`} className="space-y-2">
      <h2 className="text-lg font-semibold">{year}년</h2>
      {months && <MonthCards label={`${year}년 월 카드`} months={months} selected={selected} onSelect={onSelect} />}
      {error ? (
        <div role="status" className="space-y-2">
          <p>{year}년 지출을 불러오지 못했습니다.</p>
          <button type="button" className="rounded border px-3 py-1"
            onClick={() => { setError(false); setRetry((value) => value + 1); }}>다시 불러오기</button>
        </div>
      ) : !months && <p role="status">월별 지출을 불러오는 중입니다.</p>}
    </section>
  );
}

export default function HistoryPage() {
  const [token, setToken] = useState<string | null | undefined>();
  const [history, setHistory] = useState<History>();
  const [selected, setSelected] = useState("");
  const [years, setYears] = useState<number[]>([]);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lastUser = useRef<string | undefined>(undefined);

  useEffect(() => {
    try {
      const { data: { subscription } } = getSupabase().auth.onAuthStateChange((_event, session) => {
        const user = session?.user;
        const verified = user?.email_confirmed_at && !user.is_anonymous ? session : null;
        if (lastUser.current !== verified?.user.id) {
          setHistory(undefined);
          setSelected("");
          setYears([]);
          setError(false);
          lastUser.current = verified?.user.id;
        }
        setToken(verified?.access_token ?? null);
      });
      return () => subscription.unsubscribe();
    } catch {
      const timer = window.setTimeout(() => setToken(null), 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    async function fetchHistory(accessToken: string) {
      try {
        const { months } = await loadHistory<{ months: Month[] }>(accessToken, controller.signal);
        const key = selected || months[0].key;
        const { expenses } = await loadHistory<{ expenses: Expense[] }>(accessToken, controller.signal, { month: key });
        if (!controller.signal.aborted) setHistory({ months, selected: key, expenses });
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void fetchHistory(token);
    return () => controller.abort();
  }, [token, selected, attempt]);

  function addYear(year: number) {
    setYears((shown) => shown.includes(year) ? shown : [...shown, year].sort((a, b) => b - a));
  }

  let nextYear = history ? Number(history.months[0].key.slice(0, 4)) - 1 : 0;
  while (years.includes(nextYear)) nextYear -= 1;

  const displayedMonth = selected || history?.selected;

  function selectMonth(month: string) {
    setSelected(month);
    setError(false);
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-5 py-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">과거 지출</h1>
        <Link href="/" className="rounded border px-3 py-2 text-sm"><span aria-hidden="true">← </span>뒤로 가기</Link>
      </header>
      {token === null && <p>과거 지출을 보려면 첫 화면에서 이메일로 로그인하세요.</p>}
      {token === undefined && <p role="status">로그인 상태를 확인하는 중입니다.</p>}
      {token && (
        <>
          {history && (
            <>
              <MonthCards label="최근 12개월 지출" months={history.months}
                selected={displayedMonth} onSelect={selectMonth} />
              {years.map((year) => (
                <YearCards key={year} year={year} token={token} attempt={attempt}
                  selected={displayedMonth} onSelect={selectMonth} />
              ))}
              {(nextYear > 0 || years.length > 0) && (
                <div className="flex flex-wrap gap-2">
                  {nextYear > 0 && (
                    <button type="button" className="rounded border px-3 py-2 text-sm"
                      onClick={() => addYear(nextYear)}>
                      이전 년도 더 불러오기
                    </button>
                  )}
                  {years.length > 0 && (
                    <button type="button" className="rounded border px-3 py-2 text-sm"
                      onClick={() => setYears([])}>
                      이전 년도 닫기
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {error ? (
            <div role="status" className="space-y-2">
              <p>지출을 불러오지 못했습니다.</p>
              <button type="button" className="rounded border px-3 py-1"
                onClick={() => { setError(false); setAttempt((value) => value + 1); }}>다시 불러오기</button>
            </div>
          ) : history && displayedMonth === history.selected ? (
            <section aria-labelledby="month-title" className="space-y-3">
              <h2 id="month-title" className="text-lg font-semibold">{monthLabel(history.selected)} 지출 내역</h2>
              {history.expenses.length ? <ExpenseTable key={history.selected} expenses={history.expenses} token={token}
                onChange={(month) => {
                  if (month) {
                    selectMonth(month);
                    if (!history.months.some(({ key }) => key === month)) {
                      addYear(Number(month.slice(0, 4)));
                    }
                  }
                  setAttempt((value) => value + 1);
                }} /> : <p>이 달의 지출이 없습니다.</p>}
            </section>
          ) : <p role="status">지출을 불러오는 중입니다.</p>}
        </>
      )}
    </main>
  );
}
