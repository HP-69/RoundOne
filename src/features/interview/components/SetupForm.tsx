"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { startInterview } from "@/features/interview/client";
import { DEFAULT_TOPICS, TOPIC_COUNTS, type StartRequest } from "@/features/interview/schemas";
import { LEVELS, POSITIONS, ROUNDS, type Level, type Round } from "@/features/position/catalog";
import { ResumeUpload } from "@/features/position/components/ResumeUpload";
import { MAX_CONTEXT_CHARS } from "@/features/position/schemas";
import { ChoiceCards } from "@/shared/ui/ChoiceCards";
import { TextArea, TextField } from "@/shared/ui/fields";

const MINUTES_PER_TOPIC = 4;

export function SetupForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [level, setLevel] = useState<Level>("mid");
  const [round, setRound] = useState<Round>("technical");
  const [topicCount, setTopicCount] = useState<NonNullable<StartRequest["topicCount"]>>(DEFAULT_TOPICS);
  const [jobDescription, setJobDescription] = useState("");
  const [resume, setResume] = useState("");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStarting(true);
    setError(null);
    try {
      const session = await startInterview({ title, company, level, round, topicCount, jobDescription, resume });
      router.push(`/interview/${session.id}`);
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-9">
      <div className="grid gap-5 sm:grid-cols-[3fr_2fr]">
        <TextField
          label="Job title"
          value={title}
          onChange={setTitle}
          suggestions={Object.keys(POSITIONS)}
          minLength={2}
          maxLength={100}
          required
          placeholder="Backend Engineer"
        />
        <TextField label="Company" optional value={company} onChange={setCompany} maxLength={100} />
      </div>

      <TextArea
        label="Job description"
        optional
        help="Paste the posting. Questions are built from what it asks for."
        value={jobDescription}
        onChange={setJobDescription}
        maxLength={MAX_CONTEXT_CHARS}
        rows={6}
      />
      <TextArea
        label="Your resume"
        optional
        help="Lets the interviewer ask about work you've actually done. It's sent to the AI provider, so leave out contact details."
        action={<ResumeUpload onText={setResume} />}
        value={resume}
        onChange={setResume}
        maxLength={MAX_CONTEXT_CHARS}
        rows={4}
      />

      <ChoiceCards
        legend="Level"
        name="level"
        value={level}
        onChange={setLevel}
        options={LEVELS}
        columns="grid-cols-2 sm:grid-cols-4"
      />
      <ChoiceCards
        legend="Round"
        name="round"
        value={round}
        onChange={setRound}
        options={ROUNDS}
        columns="grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4"
      />
      <ChoiceCards
        legend="Length"
        name="length"
        value={String(topicCount)}
        onChange={(value) => setTopicCount(Number(value) as typeof topicCount)}
        options={Object.fromEntries(
          TOPIC_COUNTS.map((n) => [n, { label: `${n} topics`, blurb: `About ${n * MINUTES_PER_TOPIC} min` }]),
        )}
        columns="grid-cols-3"
      />

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm whitespace-pre-line text-red-800">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={starting}
        className="w-full rounded-xl bg-pine px-6 py-4 text-lg font-semibold text-white transition-colors hover:bg-pine-deep disabled:opacity-70 sm:w-auto"
      >
        {starting ? "Reading the role and planning questions…" : "Start interview"}
      </button>
    </form>
  );
}
