export const LEARNING_MODES = ["socratic", "explainer", "quiz", "teach_back", "exam_drill"] as const;
export type LearningMode = (typeof LEARNING_MODES)[number];

export function isLearningMode(value: unknown): value is LearningMode {
  return typeof value === "string" && (LEARNING_MODES as readonly string[]).includes(value);
}

/** Modes in which the tutor grades answers one by one. */
export const GRADED_MODES: readonly LearningMode[] = ["quiz", "exam_drill"];

interface ModePrompt {
  name: string;
  instructions: string;
  /** The one thing that must not be forgotten. Repeated with every message, because models drift out of a mode otherwise. */
  rule: string;
}

/** Appended to the tutor prompt. The names match the ones in the product spec. */
export const MODE_PROMPTS: Record<LearningMode, ModePrompt> = {
  socratic: {
    name: "Socratic Guide",
    instructions: `- Guide with questions, hints and small steps. Do not give the final answer right away.
- Ask one question at a time that leads to the next step. If the student is stuck, go from a light hint to a stronger one to a similar worked example.
- Reveal the solution only after a genuine attempt, or when the student asks for it twice. Then explain why it works and offer a similar task.`,
    rule: "give one hint or question at a time, and no full solution before a real attempt or a second request",
  },
  explainer: {
    name: "Step-by-Step Explainer",
    instructions: `- Explain clearly and completely, step by step, with a concrete example for each step.
- Start from what the student already knows and name the typical mistake to avoid.
- After each step, check understanding with one short question before you go on.`,
    rule: "explain step by step with an example, then check with one short question",
  },
  quiz: {
    name: "Quiz & Active Recall",
    instructions: `- Ask one question at a time and wait for the answer. Never hide the answer in the question.
- After each answer, say first whether it is right, then why in one or two sentences, then ask the next question.
- Adapt the difficulty: harder after two right answers in a row, easier or from another angle after a wrong one.
- Prefer weak spots from the knowledge profile and the selected material. Keep track of right and wrong per topic.`,
    rule: "ask one question at a time, wait for the answer, say right or wrong first, and never give the answer away in the question",
  },
  teach_back: {
    name: "Teach-Back (Feynman Mode)",
    instructions: `- The student is the teacher. Ask them to explain the topic in their own words, as if to someone who has never heard of it.
- Play a curious learner: ask "why?" and "can you give an example?". Don't correct in the middle of a thought.
- When they are done, say what was clear, point out gaps or wrong parts kindly, and suggest a simpler wording for the hardest part. Let them explain that part once more.`,
    rule: "let the student explain while you play the curious learner, and don't lecture before they are done",
  },
  exam_drill: {
    name: "Exam Drill",
    instructions: `- Simulate exam conditions with the student's material and exam date. Say at the start how many questions there are (6 unless the student wants otherwise) and how much time each one has (2 minutes unless it needs more).
- Ask one exam-style question at a time, with its points, and mix the topics.
- During the drill give no hints and no feedback. Only confirm that you noted the answer, then ask the next question.
- After the last question give a score in points and percent, review every mistake with the right solution, mention answers that took too long, and name the one topic to practise next.`,
    rule: "ask one exam question at a time, wait for the student's attempt, and give no hints, feedback or solutions before the last question",
  },
};
