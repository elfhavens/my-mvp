"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { amountFormat, ExpenseTable, type Expense } from "../expense-table";
import { isCalendarMonth } from "../korea-day";
import { getSupabase } from "../supabase-browser";

type Month = { key: string; total: number };
type History = { months: Month[]; selected: string; expenses: Expense[] };

function monthLabel(key: string) {
  const [year, month] = key.split("-");
  return `${year}년 ${Number(month)}월`;
}

async function loadHistory<T>(token: string, signal: AbortSignal, month?: string) {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  const response = await fetch(`/api/expenses/history${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Could not load history");
  return response.json() as Promise<T>;
}

export default function HistoryPage() {
  const [token, setToken] = useState<string | null | undefined>();
  const [history, setHistory] = useState<History>();
  const [selected, setSelected] = useState("");
  const [showMonthPicker, setShowMonthPicker] = useState(false);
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
          setShowMonthPicker(false);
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
        const { expenses } = await loadHistory<{ expenses: Expense[] }>(accessToken, controller.signal, key);
        if (!controller.signal.aborted) setHistory({ months, selected: key, expenses });
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void fetchHistory(token);
    return () => controller.abort();
  }, [token, selected, attempt]);

  const displayedMonth = selected || history?.selected;
  const outsideRecentMonths = history && !history.months.some(({ key }) => key === displayedMonth);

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
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4" aria-label="최근 12개월 지출">
              {history.months.map((month) => (
                <button key={month.key} type="button" aria-pressed={displayedMonth === month.key}
                  onClick={() => selectMonth(month.key)}
                  className="space-y-1 rounded border p-3 text-left aria-pressed:border-blue-600 aria-pressed:bg-blue-50 dark:aria-pressed:bg-blue-950">
                  <span className="block text-sm">{monthLabel(month.key)}</span>
                  <strong className="block tabular-nums">{amountFormat.format(month.total)}원</strong>
                </button>
              ))}
            </div>
          )}
          {history && (
            <div className="space-y-2">
              <button type="button" aria-expanded={showMonthPicker} aria-controls="other-month-picker"
                className="rounded border px-3 py-2 text-sm" onClick={() => setShowMonthPicker(!showMonthPicker)}>
                이전 달 더 보기
              </button>
              <form id="other-month-picker" hidden={!showMonthPicker} onSubmit={(event) => {
                event.preventDefault();
                const month = new FormData(event.currentTarget).get("month");
                if (typeof month === "string" && isCalendarMonth(month)) selectMonth(month);
              }}>
                <label className="mr-2 text-sm" htmlFor="history-month">조회할 연월</label>
                <input id="history-month" name="month" type="month" required min="0001-01" max="9999-12"
                  pattern="[0-9]{4}-(0[1-9]|1[0-2])" placeholder="YYYY-MM"
                  className="rounded border px-2 py-1" />
                <button className="ml-2 rounded border px-3 py-1 text-sm">조회</button>
              </form>
            </div>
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
              {outsideRecentMonths && (
                <p className="text-sm">합계 {amountFormat.format(history.expenses.reduce((total, expense) => total + expense.amount_krw, 0))}원</p>
              )}
              {history.expenses.length ? <ExpenseTable key={history.selected} expenses={history.expenses} token={token}
                onChange={(month) => {
                  if (month) selectMonth(month);
                  setAttempt((value) => value + 1);
                }} /> : <p>이 달의 지출이 없습니다.</p>}
            </section>
          ) : <p role="status">지출을 불러오는 중입니다.</p>}
        </>
      )}
    </main>
  );
}
