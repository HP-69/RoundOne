import type { Topic } from "@/features/interview/schemas";

export function TopicProgress({
  topics,
  topicIndex,
  followUpCount,
}: {
  topics: Topic[];
  topicIndex: number;
  followUpCount: number;
}) {
  return (
    <div>
      <ol className="flex gap-1.5" aria-label="Topics">
        {topics.map((topic, i) => (
          <li
            key={topic.title}
            aria-current={i === topicIndex ? "step" : undefined}
            className={`h-1.5 flex-1 rounded-full ${i < topicIndex ? "bg-mint/60" : i === topicIndex ? "bg-mint" : "bg-room-line"}`}
          >
            <span className="sr-only">{topic.title}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-room-muted">
        Topic {topicIndex + 1} of {topics.length}:{" "}
        <span className="font-semibold text-room-text">{topics[topicIndex].title}</span>
        {followUpCount > 0 && (
          <span className="ml-2 rounded-md bg-room-line px-2 py-0.5 text-mint">Follow-up {followUpCount}</span>
        )}
      </p>
    </div>
  );
}
