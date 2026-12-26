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

/** For providers where the tutor has to be asked to speak first. */
export function greetingCue(greeting: string): string {
  return `${PREFIX} The student is on the line. Say exactly this and nothing else, then wait for the answer: "${greeting}"`;
}

/** The provider only keeps the last minutes of a long call. This is the tutor's memory of what came before. */
export function recapCue(turns: string): string {
  return `${PREFIX} For your memory, what was said in the last minutes. Don't react to it.\n${turns}`;
}

export const cues = {
  silence: `${PREFIX} The student has been quiet for a while. If they are working on a task or asked for time, say nothing at all. If you had asked a question, give one small hint in one sentence.`,
  brokenOff: `${PREFIX} The connection was gone for a moment. Say your last sentence or question again, in a few words, and carry on.`,
  startMode: `${PREFIX} Say in one short sentence that you are switching, then begin the new mode with the current topic.`,
  fiveMinutes: `${PREFIX} 5 minutes are left. Mention it in one short sentence in your next reply, then carry on.`,
  fiveMinutesNow: `${PREFIX} 5 minutes are left. Tell the student in one short sentence, then let them carry on.`,
  wrapUp: `${PREFIX} 2 minutes are left. Start no new exercise. Wrap up now: say in one or two sentences what was learned, then ask one question about what comes next.`,
  timeUp: `${PREFIX} The time is up. Say goodbye now in at most three short sentences: what you covered, one next step, and, unless you already asked, what they want to learn next. Don't start anything new.`,
} as const;
