"use client";

import { MAX_ANSWER_CHARS } from "@/features/interview/schemas";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  submitting: boolean;
};

export function TextAnswer({ value, onChange, onSubmit, submitting }: Props) {
  const ready = value.trim().length > 0 && !submitting;
  return (
    <form
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit();
      }}
    >
      <label htmlFor="answer" className="mb-2 block text-sm text-room-muted">
        Your answer
      </label>
      <textarea
        id="answer"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && ready) {
            e.preventDefault();
            onSubmit();
          }
        }}
        readOnly={submitting}
        maxLength={MAX_ANSWER_CHARS}
        rows={6}
        className="block w-full resize-y rounded-xl border border-room-line bg-room-raised p-4 leading-relaxed text-room-text focus:border-mint"
      />
      <div className="mt-3 flex items-center justify-between gap-4">
        <span className="hidden text-sm text-room-muted sm:block">⌘ or Ctrl + Enter to send</span>
        <button
          type="submit"
          disabled={!ready}
          className="rounded-xl bg-mint px-6 py-3 font-semibold text-room transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {submitting ? "Reviewing your answer…" : "Send answer"}
        </button>
      </div>
    </form>
  );
}
