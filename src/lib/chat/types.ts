import type { Citation } from "../tutor/citations";
import type { LearningMode } from "../tutor/modes";

export interface ChatAttachment {
  path: string;
  name: string;
  /** Temporary link for the browser. Not stored. */
  url?: string;
}

export interface ChatMessage {
  id: string;
  role: "student" | "tutor";
  content: string;
  mode: LearningMode;
  attachments: ChatAttachment[];
  citations: Citation[];
  createdAt: string;
}

export interface QuizScore {
  correct: number;
  total: number;
}

/** One JSON object per line. */
export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "score"; score: QuizScore }
  | { type: "done"; message: ChatMessage }
  | { type: "error"; code: "limit" | "failed" | "busy" };
