import { type LearningMode, MODE_PROMPTS } from "../tutor/modes";

/**
 * Notes from the app to the tutor during a call. The tutor acts on them but
 * never reads them aloud, and they never show up in a transcript.
 */
const PREFIX = "[System]";

export function isCue(text: string): boolean {
  return text.trimStart().startsWith(PREFIX);
}

export function modeCue(mode: LearningMode): string {
  const { name, instructions } = MODE_PROMPTS[mode];
  return `${PREFIX} The student switched the learning mode to "${name}". From now on follow these instructions instead of the earlier mode:\n${instructions}`;
}

export const cues = {
  startMode: `${PREFIX} Say in one short sentence that you are switching, then begin the new mode with the current topic.`,
  fiveMinutes: `${PREFIX} 5 minutes are left. Mention it in one short sentence in your next reply, then carry on.`,
  fiveMinutesNow: `${PREFIX} 5 minutes are left. Tell the student in one short sentence, then let them carry on.`,
  wrapUp: `${PREFIX} 2 minutes are left. Start no new exercise. Wrap up now: say in one or two sentences what was learned, then ask one question about what comes next.`,
  timeUp: `${PREFIX} The time is up. Say goodbye now in at most three short sentences: what you covered, one next step, and, unless you already asked, what they want to learn next. Don't start anything new.`,
} as const;
