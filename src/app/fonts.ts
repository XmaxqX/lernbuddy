import { Gabarito, Hanken_Grotesk, Playwrite_DE_Grund } from "next/font/google";

/** Compact enough for long German words, and its tailed l never reads as 1 or I next to formulas. */
const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

const gabarito = Gabarito({
  variable: "--font-gabarito",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

/** The school handwriting taught in German-speaking classrooms. Only for the student's own ink. */
const handSchool = Playwrite_DE_Grund({
  variable: "--font-hand-school",
  weight: "400",
  display: "swap",
});

export const fontVariables = `${hanken.variable} ${gabarito.variable} ${handSchool.variable}`;
