"use client";

import { useActionState } from "react";
import { login, type LoginState } from "@/app/admin/actions";

const INITIAL: LoginState = { error: null };

export function PinForm() {
  const [state, formAction, pending] = useActionState(login, INITIAL);
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-4 px-4 py-16">
      <h1 className="text-2xl font-semibold">Reception</h1>
      <form action={formAction} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
        <label htmlFor="pin" className="text-sm font-medium">
          Staff PIN
        </label>
        <input
          id="pin"
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          required
          autoFocus
          className="min-h-12 rounded-lg border border-line bg-background px-3 text-lg tracking-widest"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-12 cursor-pointer rounded-lg bg-accent font-semibold text-background disabled:opacity-60"
        >
          {pending ? "Checking…" : "Open dashboard"}
        </button>
        <p className="min-h-5 text-sm text-band-long-ink" aria-live="polite">
          {state.error}
        </p>
      </form>
    </main>
  );
}
