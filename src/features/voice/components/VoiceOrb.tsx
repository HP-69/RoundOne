"use client";

import { useEffect, useEffectEvent, useRef } from "react";

type Props = {
  name: string;
  /** What this side is doing, in words. Never shown by movement or colour alone. */
  status: string;
  active: boolean;
  /** Loudness from 0 to 1, read on every frame. */
  level: () => number;
  tone: "mint" | "marker";
};

/** The middle bars move most, so the shape reads as a voice. */
const BARS = [0.45, 0.75, 1, 0.75, 0.45];
const REST = 0.14;
const TONES = {
  mint: { ring: "bg-mint", bar: "bg-mint", edge: "border-mint" },
  marker: { ring: "bg-marker", bar: "bg-marker", edge: "border-marker" },
};

/** One person in the call: rings and a waveform that follow their real volume. */
export function VoiceOrb({ name, status, active, level, tone }: Props) {
  const rings = useRef<HTMLDivElement>(null);
  const bars = useRef<HTMLDivElement>(null);
  const read = useEffectEvent(level);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let shown = 0;
    // Straight to the DOM: rendering React sixty times a second would be wasteful.
    const draw = (time: number) => {
      const now = read();
      // Up at once, down slowly, as a voice sounds.
      shown = Math.max(now, shown * 0.88);
      if (!still) {
        [...(rings.current?.children ?? [])].forEach((ring, i) => {
          (ring as HTMLElement).style.transform = `scale(${1 + shown * (0.22 + i * 0.24)})`;
        });
      }
      [...(bars.current?.children ?? [])].forEach((bar, i) => {
        const ripple = still ? 1 : 0.75 + 0.25 * Math.sin(time / 90 + i * 1.7);
        (bar as HTMLElement).style.transform = `scaleY(${Math.max(REST, Math.min(1, shown * BARS[i] * ripple * 1.4))})`;
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  const { ring, bar, edge } = TONES[tone];
  return (
    <div className="flex w-36 flex-col items-center sm:w-52">
      <div className="relative grid size-28 place-items-center sm:size-40">
        <div ref={rings} aria-hidden="true" className={`transition-opacity ${active ? "opacity-100" : "opacity-40"}`}>
          <span className={`absolute inset-0 rounded-full opacity-20 ${ring}`} />
          <span className={`absolute inset-0 rounded-full opacity-10 ${ring}`} />
        </div>
        <div
          ref={bars}
          aria-hidden="true"
          className={`relative flex size-full items-center justify-center gap-1.5 rounded-full border-2 bg-room-raised transition-colors sm:gap-2 ${active ? edge : "border-room-line"}`}
        >
          {BARS.map((_, i) => (
            <span
              key={i}
              className={`h-12 w-1.5 rounded-full sm:h-16 sm:w-2 ${bar} ${active ? "" : "opacity-50"}`}
              style={{ transform: `scaleY(${REST})` }}
            />
          ))}
        </div>
      </div>
      <p className="mt-5 font-semibold">{name}</p>
      <p className="mt-0.5 text-center text-sm text-room-muted">{status}</p>
    </div>
  );
}
