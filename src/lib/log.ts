type Fields = Record<string, unknown>;
type Level = "info" | "warn" | "error";

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack?.split("\n").slice(0, 6).join("\n") };
  }
  // Supabase reports errors as plain objects.
  if (typeof error === "object" && error !== null && "message" in error) {
    return { message: String(error.message), code: "code" in error ? error.code : undefined };
  }
  return { message: String(error) };
}

function write(level: Level, event: string, fields: Fields = {}) {
  const { error, ...rest } = fields;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...rest,
    ...(error === undefined ? {} : { error: serializeError(error) }),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** One JSON object per line. Never pass message texts, transcripts or e-mail addresses. */
export const log = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
