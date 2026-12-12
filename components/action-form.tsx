"use client";
// One form wrapper for every server action: optional confirmation, pending state, result message.
import { startTransition, useActionState, useRef, type ReactNode } from "react";
import { btnClass, type Variant } from "@/components/ui";
import type { ActionState } from "@/lib/constants";

export function ActionForm({
  action,
  submit,
  variant,
  confirm,
  reset,
  className,
  children,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  submit: string;
  variant?: Variant;
  /** Shown in a confirmation box before the action runs. */
  confirm?: string;
  /** Clear the fields after a successful save ("add" forms). */
  reset?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, send, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await action(prev, fd);
    if (result?.ok && reset) form.current?.reset();
    return result;
  }, null);
  return (
    <form
      ref={form}
      className={className}
      // Submitted by hand so a refused save does not reset what the user typed.
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => send(fd));
      }}
    >
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btnClass(variant)}>
          {pending ? "Saving…" : submit}
        </button>
        {state && (
          <p role={state.ok ? "status" : "alert"} className={`text-sm font-medium ${state.ok ? "text-green-700" : "text-red-700"}`}>
            {state.ok && <span aria-hidden>✓ </span>}
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
