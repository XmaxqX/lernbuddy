// The browser console stays quiet, except for real errors.
type Log = (event: string, fields?: Record<string, unknown>) => void;
const silent: Log = () => undefined;
export const log: Record<"info" | "warn" | "error", Log> = {
  info: silent,
  warn: silent,
  error: (event, fields) => console.error(event, fields),
};
