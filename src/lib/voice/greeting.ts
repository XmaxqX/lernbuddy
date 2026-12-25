import type { LearningMode } from "../tutor/modes";

interface GreetingInput {
  language: "de" | "en";
  name: string | null;
  mode: LearningMode;
  /** Chosen topic, or the name of the only chosen document. */
  topic: string | null;
  /** Without notes yet, the tutor introduces itself, including that it is an AI. */
  firstCall: boolean;
  /** The student comes back after the connection dropped. */
  resumed: boolean;
}

const OPENERS: Record<"de" | "en", Record<LearningMode, { open: string; topic: (topic: string) => string }>> = {
  de: {
    socratic: {
      open: "Woran arbeitest du gerade?",
      topic: (topic) => `Heute geht es um das Thema ${topic}. Wo genau hakt es?`,
    },
    explainer: {
      open: "Was soll ich dir erklären?",
      topic: (topic) => `Ich erkläre dir das Thema ${topic}. Was weißt du schon darüber?`,
    },
    quiz: {
      open: "Zu welchem Thema soll ich dich abfragen?",
      topic: (topic) => `Ich frage dich zum Thema ${topic} ab. Bist du bereit?`,
    },
    teach_back: {
      open: "Heute erklärst du, und ich frage nach. Welches Thema nimmst du?",
      topic: (topic) => `Heute erklärst du mir das Thema ${topic}, und ich frage nach. Fang einfach an.`,
    },
    exam_drill: {
      open: "Wir üben für die Prüfung. Welches Thema kommt dran?",
      topic: (topic) => `Wir üben für die Prüfung, Thema ${topic}. Sollen wir loslegen?`,
    },
  },
  en: {
    socratic: {
      open: "What are you working on right now?",
      topic: (topic) => `Today's topic is ${topic}. Where exactly are you stuck?`,
    },
    explainer: {
      open: "What would you like me to explain?",
      topic: (topic) => `Let me explain the topic ${topic}. What do you already know about it?`,
    },
    quiz: {
      open: "Which topic should I quiz you on?",
      topic: (topic) => `I'll quiz you on ${topic}. Ready?`,
    },
    teach_back: {
      open: "Today you explain and I ask questions. Which topic do you pick?",
      topic: (topic) => `Today you explain the topic ${topic} to me and I ask questions. Go ahead.`,
    },
    exam_drill: {
      open: "Let's practise for the exam. Which topic is it?",
      topic: (topic) => `Let's practise for the exam, topic ${topic}. Shall we start?`,
    },
  },
};

/** The first thing the student hears. Written here, not by the model, so it comes without a pause. */
export function greeting({ language, name, mode, topic, firstCall, resumed }: GreetingInput): string {
  const german = language === "de";
  const to = name ? ` ${name}` : "";
  if (resumed) {
    return german ? `Da bin ich wieder${name ? `,${to}` : ""}. Machen wir weiter, wo wir waren?` : `I'm back${name ? `,${to}` : ""}. Shall we pick up where we left off?`;
  }
  const hello = german
    ? firstCall
      ? `Hallo${to}! Ich bin Lernbuddy, dein KI-Nachhilfelehrer.`
      : `Hallo${to}, schön, dass du wieder da bist!`
    : firstCall
      ? `Hi${to}! I'm Lernbuddy, your AI tutor.`
      : `Hi${to}, good to have you back!`;
  const opener = OPENERS[language][mode];
  const spoken = topic?.replace(/[_*#<>{}[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${hello} ${spoken ? opener.topic(spoken) : opener.open}`;
}
