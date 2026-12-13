"use client";

import { useState } from "react";
import { koreaDateKey, recentKoreaMonths } from "./korea-day";

export type Expense = {
  id: string;
  title: string | null;
  amount_krw: number;
  created_at: string;
  spent_on: string;
};

export const amountFormat = new Intl.NumberFormat("ko-KR");

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

type EditField = "spent_on" | "title";
type Draft = { id: string; field: EditField; value: string; min?: string; max?: string };

export function ExpenseTable({ expenses, token, onChange }: {
  expenses: Expense[];
  token: string;
  onChange: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ids = expenses.map(({ id }) => id);
  const selectedIds = checked.filter((id) => ids.includes(id));
  const allChecked = ids.length > 0 && selectedIds.length === ids.length;

  async function mutate(method: "PATCH" | "DELETE", body: Draft | { ids: string[] }) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/expenses", {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error("Expense mutation failed");

      setDraft(null);
      setConfirmDelete(false);
      setChecked([]);
      onChange();
    } catch {
      setError(method === "PATCH" ? "수정하지 못했습니다. 다시 시도해 주세요." : "삭제하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  function toggleEditing() {
    setEditing(!editing);
    setChecked([]);
    setDraft(null);
    setConfirmDelete(false);
    setError("");
  }

  const disabled = busy || confirmDelete;
  const buttonClass = "rounded border px-2 py-1 text-sm disabled:opacity-50";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={toggleEditing} disabled={busy} className={buttonClass}>
          {editing ? "편집 완료" : "편집"}
        </button>
        {editing && (
          <>
            <label className="inline-flex items-center gap-2 rounded border px-2 py-1 text-sm">
              <input type="checkbox" checked={allChecked} disabled={disabled || !ids.length}
                onChange={() => setChecked(allChecked ? [] : ids)} />
              전체 선택/해제
            </label>
            <button type="button" disabled={disabled || !selectedIds.length} className={buttonClass}
              onClick={() => { setConfirmDelete(true); setDraft(null); setError(""); }}>삭제</button>
          </>
        )}
      </div>
      {confirmDelete && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="삭제 확인">
          <p>선택한 지출 {selectedIds.length}건을 삭제할까요?</p>
          <button type="button" disabled={busy || !selectedIds.length} className={buttonClass}
            onClick={() => void mutate("DELETE", { ids: selectedIds })}>삭제 확인</button>
          <button type="button" disabled={busy} className={buttonClass}
            onClick={() => { setConfirmDelete(false); setError(""); }}>취소</button>
        </div>
      )}
      {draft && (
        <form key={`${draft.id}:${draft.field}`} className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("value");
          if (!busy && typeof value === "string") {
            void mutate("PATCH", { id: draft.id, field: draft.field, value });
          }
        }}>
          <label htmlFor="expense-edit">{draft.field === "title" ? "제목 수정" : "날짜 수정"}</label>
          <input id="expense-edit" name="value" type={draft.field === "title" ? "text" : "date"} defaultValue={draft.value}
            disabled={busy} maxLength={80} required={draft.field === "spent_on"}
            min={draft.min}
            max={draft.max}
            className="min-w-0 rounded border px-2 py-1" />
          <button type="submit" disabled={busy} className={buttonClass}>수정 저장</button>
          <button type="button" disabled={busy} className={buttonClass}
            onClick={() => { setDraft(null); setError(""); }}>취소</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b text-left">
            <tr>
              {editing && <th scope="col" className="px-2">선택</th>}
              <th scope="col" className="py-2 pr-3">제목</th>
              <th scope="col" className="py-2 pr-3">지출 날짜</th>
              <th scope="col" className="py-2 text-right">금액</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {expenses.map((expense) => (
              <tr key={expense.id}>
                {editing && (
                  <td className="px-2">
                    <input type="checkbox" checked={checked.includes(expense.id)} disabled={disabled}
                      aria-label={`${expense.title ?? "제목 없는 지출"} ${expense.spent_on} ${amountFormat.format(expense.amount_krw)}원 선택`}
                      onChange={(event) => {
                        const isChecked = event.target.checked;
                        setChecked((previous) => isChecked ? [...previous, expense.id] : previous.filter((id) => id !== expense.id));
                      }} />
                  </td>
                )}
                <td className="max-w-44 break-words py-2 pr-3">
                  {editing ? (
                    <button type="button" disabled={disabled} className="text-left underline underline-offset-2"
                      onClick={() => { setError(""); setDraft({ id: expense.id, field: "title", value: expense.title ?? "" }); }}>
                      {expense.title ?? "제목 추가"}
                    </button>
                  ) : (expense.title ?? "—")}
                </td>
                <td className="whitespace-nowrap py-2 pr-3">
                  {editing ? (
                    <button type="button" disabled={disabled} className="underline underline-offset-2"
                      onClick={() => {
                        const now = Date.now();
                        const months = recentKoreaMonths(now);
                        setError("");
                        setDraft({
                          id: expense.id,
                          field: "spent_on",
                          value: expense.spent_on,
                          min: koreaDateKey(months[months.length - 1].start),
                          max: koreaDateKey(now),
                        });
                      }}>
                      {expense.spent_on}
                    </button>
                  ) : <time dateTime={expense.spent_on}>{expense.spent_on}</time>}
                  <time className="block text-xs opacity-75" dateTime={expense.created_at}>
                    저장 {dateFormat.format(new Date(expense.created_at))}
                  </time>
                </td>
                <td className="whitespace-nowrap py-2 text-right tabular-nums">{amountFormat.format(expense.amount_krw)}원</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
