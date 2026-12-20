import { currentRequestId } from "./requestContext";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const ORDER: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };

function threshold(): number {
  const configured = process.env.LOG_LEVEL as Level | undefined;
  if (configured && configured in ORDER) return ORDER[configured];
  return process.env.NODE_ENV === "test" ? ORDER.error + 1 : ORDER.info;
}

function serialize(value: unknown): unknown {
  if (!(value instanceof Error)) return value;
  return {
    name: value.name,
    message: value.message,
    stack: value.stack,
    ...(value.cause ? { cause: serialize(value.cause) } : {}),
  };
}

/**
 * One JSON object per line. Never pass answers, resumes or job descriptions: logs are for
 * operating the service, and those belong to the candidate.
 */
function write(level: Level, event: string, fields: Fields = {}) {
  if (ORDER[level] < threshold()) return;
  const entries = Object.entries(fields).map(([key, value]) => [key, serialize(value)]);
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    event,
    requestId: currentRequestId(),
    ...Object.fromEntries(entries),
  });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const log = {
  debug: (event: string, fields?: Fields) => write("debug", event, fields),
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
