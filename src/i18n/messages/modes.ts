import { defineMessages } from "../define";

export const modes = defineMessages({
  de: {
    label: "Lernmodus",
    change: "Modus wechseln",
    socratic: "Schritt für Schritt fragen",
    socratic_hint: "Fragen und Hinweise statt fertiger Lösung. Die gibt es erst nach einem echten Versuch.",
    explainer: "Erklären",
    explainer_hint: "Alles der Reihe nach erklärt, mit Beispielen und kurzen Kontrollfragen.",
    quiz: "Quiz",
    quiz_hint: "Eine Frage nach der anderen. Es wird schwerer, wenn du gut bist.",
    teach_back: "Du erklärst",
    teach_back_hint: "Du erklärst das Thema, Lernbuddy fragt neugierig nach und findet die Lücken.",
    exam_drill: "Prüfungstraining",
    exam_drill_hint: "Fragen mit Zeitlimit und ohne Hilfe. Punkte und Fehler gibt es am Ende.",
  },
  en: {
    label: "Learning mode",
    change: "Change mode",
    socratic: "Guide me with questions",
    socratic_hint: "Questions and hints instead of a finished solution. That comes only after a real attempt.",
    explainer: "Explain it",
    explainer_hint: "Explained in order, with examples and quick checks.",
    quiz: "Quiz",
    quiz_hint: "One question after the other. It gets harder when you do well.",
    teach_back: "You explain",
    teach_back_hint: "You explain the topic, Lernbuddy asks curious questions and finds the gaps.",
    exam_drill: "Exam drill",
    exam_drill_hint: "Timed questions, no help. Score and mistakes at the end.",
  },
});
