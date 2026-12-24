"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { startInterview } from "@/features/interview/client";
import { DEFAULT_TOPICS, TOPIC_COUNTS, type StartRequest, type TransportMode } from "@/features/interview/schemas";
import { LEVELS, POSITIONS, ROUNDS, type Level, type Round } from "@/features/position/catalog";
import { GithubProjects } from "@/features/position/components/GithubProjects";
import { ResumeUpload } from "@/features/position/components/ResumeUpload";
import { MAX_CONTEXT_CHARS } from "@/features/position/schemas";
import { ChoiceCards } from "@/shared/ui/ChoiceCards";
import { TextArea, TextField } from "@/shared/ui/fields";

const MINUTES_PER_TOPIC = 4;

type Props = { transports: Record<TransportMode, boolean>; demo: boolean };

const transportOptions = ({ transports, demo }: Props) => ({
  realtime: {
    label: "Live conversation",
    blurb: transports.realtime ? "OpenAI Realtime over WebRTC" : "Needs OPENAI_API_KEY",
    disabled: !transports.realtime,
  },
  deepgram_stt: {
    label: "Recorded answers",
    blurb: transports.deepgram_stt ? "Deepgram speech to text" : "Needs DEEPGRAM_API_KEY",
    disabled: !transports.deepgram_stt,
  },
  text_demo: demo
    ? { label: "Demo mode", blurb: "Scripted questions, typed answers" }
    : { label: "Typing", blurb: "No microphone needed" },
});

export function SetupForm({ transports, demo }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [level, setLevel] = useState<Level>("mid");
  const [round, setRound] = useState<Round>("technical");
  const [topicCount, setTopicCount] = useState<NonNullable<StartRequest["topicCount"]>>(DEFAULT_TOPICS);
  const [jobDescription, setJobDescription] = useState("");
  const [resume, setResume] = useState("");
  const [github, setGithub] = useState("");
  const [transportMode, setTransportMode] = useState<TransportMode>(
    transports.realtime ? "realtime" : transports.deepgram_stt ? "deepgram_stt" : "text_demo",
  );
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStarting(true);
    setError(null);
    try {
      const session = await startInterview({
        title,
        company,
        level,
        round,
        topicCount,
        jobDescription,
        resume,
        github,
        transportMode,
      });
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
      <GithubProjects value={github} onChange={setGithub} />
      <TextArea
        label="Your resume or LinkedIn profile"
        optional
        help="Paste or upload it, so the interviewer can ask about work you've actually done. It's sent to the AI provider, so leave out contact details."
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

      <ChoiceCards
        legend="How you'll talk"
        name="transport"
        value={transportMode}
        onChange={setTransportMode}
        options={transportOptions({ transports, demo })}
        columns="grid-cols-1 sm:grid-cols-3"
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
