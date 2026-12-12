"use client";
// Plain-language error state with a retry: no raw error codes.
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-white p-8 text-center">
      {/* In production Next replaces the message of a server error, so nothing internal leaks here. */}
      <p className="text-sm text-slate-800">{error.message.length < 120 ? error.message : "Couldn't load this page."}</p>
      <button onClick={reset} className="mt-3 min-h-11 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800">
        Retry
      </button>
    </div>
  );
}
