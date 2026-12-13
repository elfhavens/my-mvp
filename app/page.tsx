"use client";

import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { getSupabase } from "./supabase-browser";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { formatExpenseInput, parseExpenseAmount } from "./expense-amount";

type SaveRequest = {
  amount: string;
  title: string;
  requestId: string;
  userId: string;
};

type Caption = readonly [string, string];

const savedCaptions: readonly Caption[] = [
  ["돈 좀 그만 탕진해, 인간아!", "그거, 내일도 꼭 사고 싶을까?"],
  ["기분 전환에 성공했네.", "카드 명세서 볼 때도 그 기분일까?"],
  ["‘한 푼 아끼면 한 푼 번다’던데.", "오늘은 몇 푼이나 놓친 거야?"],
  ["결제 적립금이 들어왔네.", "그거 받으려고 얼마 썼더라?"],
  ["가격 비교 열심히 했네.", "안 사는 쪽이랑도 비교했어?"],
  ["또 먹는데에다 썼어?", "장래희망이 똥돼지야?"],
  ["두근두근 배송 예정일~", "카드 결제일도 그렇게 기다려져? ♡"],
  ["영수증 모으지 말고 돈을 모으라구~", "통장이 울잖아?"],
  ["두 번 생각하고, 한 번만 사.", "Think twice, you know?"],
  ["당장 쇼핑 앱 안 닫으면", "키보드 위에 앉아버린다?"],
  ["일론 머스크가 30년 후엔 돈이 필요 없어진대?", "그럼 그때 사는 건 어때?"],
];

let saveVideoRequest: Promise<string> | undefined;

function loadSaveVideo() {
  saveVideoRequest ??= fetch(process.env.NEXT_PUBLIC_SAVE_VIDEO_URL!, { cache: "force-cache" })
    .then(async (response) => {
      if (!response.ok) throw new Error("Could not load save video");
      return URL.createObjectURL(await response.blob());
    })
    .catch((error: unknown) => {
      saveVideoRequest = undefined;
      throw error;
    });
  return saveVideoRequest;
}

function SavedReaction({ caption, onDismiss }: { caption: Caption; onDismiss: () => void }) {
  const [visibleWords, setVisibleWords] = useState(0);
  const [videoSrc, setVideoSrc] = useState<string>();
  const [firstLine, secondLine] = caption.map((line) => line.split(" "));
  const wordCount = firstLine.length + secondLine.length;

  useEffect(() => {
    let active = true;
    void loadSaveVideo().then(
      (url) => { if (active) setVideoSrc(url); },
      () => { if (active) setVisibleWords(wordCount); },
    );
    return () => { active = false; };
  }, [wordCount]);

  return (
    <>
      {videoSrc && (
        <video
          src={videoSrc}
          autoPlay
          muted
          playsInline
          aria-hidden="true"
          onTimeUpdate={({ currentTarget: video }) => {
            if (!Number.isFinite(video.duration)) return;
            const start = 0.25;
            const finish = Math.max(start + 0.1, video.duration - 0.75);
            const interval = (finish - start) / (wordCount - 1);
            const count = Math.max(0, 1 + Math.floor((video.currentTime - start) / interval));
            setVisibleWords(Math.min(wordCount, count));
          }}
          onEnded={() => setVisibleWords(wordCount)}
          onError={() => setVisibleWords(wordCount)}
          className="absolute inset-0 h-full w-full object-contain"
        />
      )}
      <p className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/65 to-transparent px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))] text-center text-[clamp(0.7rem,2.8vw,1.5rem)] font-medium text-white">
        나는 너의 반려 과소비요정이야.
      </p>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 bg-gradient-to-t from-black via-black/70 to-transparent px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-20 text-center">
        <p className="min-h-[4.5rem] whitespace-nowrap rounded-xl bg-black/45 px-4 py-2 text-[clamp(0.75rem,3.5vw,1.875rem)] font-bold sm:min-h-24">
          <span className="sr-only">{caption.join(" ")}</span>
          <span aria-hidden="true" className="motion-reduce:hidden">
            <span className="block">{firstLine.slice(0, visibleWords).join(" ")}</span>
            <span className="block">{secondLine.slice(0, Math.max(0, visibleWords - firstLine.length)).join(" ")}</span>
          </span>
          <span aria-hidden="true" className="hidden motion-reduce:block">
            {caption.map((line) => <span key={line} className="block">{line}</span>)}
          </span>
        </p>
        <button type="button" onClick={onDismiss}
          className="rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-neutral-900">
          반성하기
        </button>
      </div>
    </>
  );
}

function amountReaction(value: string) {
  const amount = parseExpenseAmount(value);
  if (amount === null || amount < 10_000) return "";
  return amount < 100_000 ? "꾸준해요!" : "대단해요!";
}

export default function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [savedCaption, setSavedCaption] = useState(savedCaptions[0]);
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "loginRequired" | "invalid" | "saving" | "retrying" | "saved" | "error"
  >("idle");
  const pendingSave = useRef<SaveRequest | null>(null);
  const saveInFlight = useRef<SaveRequest | null>(null);
  const currentUser = useRef<string | undefined>(undefined);
  const savedDialog = useRef<HTMLDialogElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const accessToken = session?.access_token;
  const userId = session?.user.id;
  const saveLocked = saveStatus === "saving" || saveStatus === "retrying" || saveStatus === "error";
  const reaction = saveStatus === "idle" ? amountReaction(amount) : "";

  useEffect(() => {
    if (saveStatus !== "saved") return;
    const dialog = savedDialog.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [saveStatus]);

  function dismissSavedReaction() {
    savedDialog.current?.close();
    setSaveStatus("idle");
    amountInput.current?.focus();
  }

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
        body: JSON.stringify({ amount: draft.amount, title: draft.title, requestId: draft.requestId }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error("Could not save expense");

      await response.json();
      if (pendingSave.current !== draft) return;

      pendingSave.current = null;
      setAmount("");
      setTitle("");
      setSavedCaption(savedCaptions[Math.floor(Math.random() * savedCaptions.length)]);
      setSaveStatus("saved");
    } catch {
      if (pendingSave.current === draft) setSaveStatus("error");
    } finally {
      if (saveInFlight.current === draft) saveInFlight.current = null;
    }
  }, []);

  function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (parseExpenseAmount(amount) === null) {
      setSaveStatus("invalid");
      return;
    }
    if (!accessToken || !userId) {
      setSaveStatus("loginRequired");
      document.getElementById("email")?.focus();
      return;
    }
    void saveExpense({ amount, title, requestId: crypto.randomUUID(), userId }, accessToken);
  }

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
            setTitle("");
            setSaveStatus("idle");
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

  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 py-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">소비 기록</h1>
        <Link href="/history" className="rounded border px-3 py-2 text-sm">과거 지출</Link>
      </header>
      <form onSubmit={submitExpense} className="space-y-2">
        <label htmlFor="amount" className="block font-medium">금액 (원)</label>
        <input
          id="amount"
          ref={amountInput}
          inputMode="numeric"
          value={amount}
          readOnly={saveLocked}
          aria-invalid={saveStatus === "invalid"}
          aria-describedby="amount-status"
          onChange={(event) => {
            const input = event.currentTarget;
            const raw = input.value;
            const formatted = formatExpenseInput(raw, input.selectionStart ?? raw.length);
            setAmount(formatted.value);
            setSaveStatus("idle");

            if (formatted.value !== raw) {
              window.requestAnimationFrame(() => {
                if (document.activeElement === input && input.value === formatted.value) {
                  input.setSelectionRange(formatted.cursor, formatted.cursor);
                }
              });
            }
          }}
          className="w-full rounded border border-current px-3 py-2"
        />
        <label htmlFor="expense-title" className="block font-medium">어디에 쓰셨어요?</label>
        <input
          id="expense-title"
          value={title}
          maxLength={80}
          readOnly={saveLocked}
          onChange={(event) => setTitle(event.currentTarget.value)}
          className="w-full rounded border border-current px-3 py-2"
        />
        {reaction && (
          <p role="status" className="text-sm">{reaction}</p>
        )}
        {saveStatus !== "error" && (
          <button type="submit" disabled={!amount.trim() || saveStatus === "saving" || saveStatus === "retrying"}
            className="rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
          >
            저장
          </button>
        )}
        <p id="amount-status" role="status" className="text-sm">
          {saveStatus === "loginRequired" && (accessToken ? "저장 버튼을 누르면 기록됩니다." : "이메일 로그인 후 저장을 눌러주세요.")}
          {saveStatus === "invalid" && "1원부터 999,999,999원까지 정수로 입력하세요."}
          {saveStatus === "saving" && "저장 중…"}
          {saveStatus === "retrying" && "다시 저장하는 중…"}
          {saveStatus === "error" && "저장을 확인하지 못했습니다. 입력한 내용은 남겨뒀습니다."}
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
      </form>
      {saveStatus === "saved" && (
        <dialog
          ref={savedDialog}
          aria-label="지출 저장 완료"
          className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-black text-white"
          onCancel={(event) => {
            event.preventDefault();
            dismissSavedReaction();
          }}
        >
          <SavedReaction caption={savedCaption} onDismiss={dismissSavedReaction} />
        </dialog>
      )}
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
    </main>
  );
}
