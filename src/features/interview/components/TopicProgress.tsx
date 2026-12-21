import { depthLadder } from "@/features/interview/domain/depth";
import type { SessionView } from "@/features/interview/schemas";

export function TopicProgress({
  topics,
  topicIndex,
  followUpCount,
  difficulty,
  introduced,
  position,
}: Pick<SessionView, "topics" | "topicIndex" | "followUpCount" | "difficulty" | "introduced" | "position">) {
  return (
    <div>
      <ol className="flex gap-1.5" aria-label="Topics">
        {topics.map((topic, i) => (
          <li
            key={topic.title}
            aria-current={introduced && i === topicIndex ? "step" : undefined}
            className={`h-1.5 flex-1 rounded-full ${i < topicIndex ? "bg-mint/60" : i === topicIndex && introduced ? "bg-mint" : "bg-room-line"}`}
          >
            <span className="sr-only">{topic.title}</span>
          </li>
        ))}
      </ol>
      {introduced ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-room-muted">
          <span>
            Topic {topicIndex + 1} of {topics.length}:{" "}
            <span className="font-semibold text-room-text">{topics[topicIndex].title}</span>
          </span>
          <span className="rounded-md bg-room-line px-2 py-0.5 text-mint">
            {depthLadder(position.round)[difficulty].label}
          </span>
          {followUpCount > 0 && <span>Follow-up {followUpCount}</span>}
        </p>
      ) : (
        <p className="mt-3 text-sm text-room-muted">
          <span className="font-semibold text-room-text">Introduction</span>, not scored
        </p>
      )}
    </div>
  );
}
