"use client";

import { useRef, useState } from "react";
import { uploadFile } from "@/shared/lib/http";

/** Puts the file's text in the form, so the candidate can see and edit exactly what will be used. */
export function ResumeUpload({ onText }: { onText: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setError(null);
    try {
      const { text } = await uploadFile<{ text: string }>("/api/resume/extract", file);
      onText(text);
    } catch (e) {
      setError((e as Error).message);
    }
    setReading(false);
    if (input.current) input.current.value = "";
  }

  return (
    <span className="text-right text-sm">
      <input
        ref={input}
        type="file"
        accept=".pdf,.txt,.md"
        aria-label="Upload resume file"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={reading}
        className="font-semibold text-pine hover:underline disabled:opacity-60"
      >
        {reading ? "Reading file…" : "Upload PDF"}
      </button>
      {error && (
        <span role="alert" className="mt-1 block text-red-800">
          {error}
        </span>
      )}
    </span>
  );
}
