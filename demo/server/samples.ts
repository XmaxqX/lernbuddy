import { refreshKnowledgeSummary } from "@/lib/notes/refresh";

import { emptyDatabase, insert, ME, MY_EMAIL, type Row } from "./db";
import { session } from "./session";

/** Fixed ids, so that addresses still work after a reload. */
const id = (kind: number, number: number) => `${kind}0000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

/** A moment some days from today, at a time on the visitor's clock. */
function day(offset: number, clock = "16:00"): string {
  const [hours, minutes] = clock.split(":").map(Number);
  const date = new Date();
  date.setDate(date.getDate() + offset);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}
const plus = (moment: string, seconds: number) => new Date(Date.parse(moment) + seconds * 1000).toISOString();
const calendarDay = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const MATHS = id(1, 1);
const ENGLISH = id(1, 2);
const HISTORY = id(1, 3);
const BIOLOGY = id(1, 4);
const SCRIPT = id(2, 1);
const CALL = id(4, 1);
const CALL_SUMMARY = id(5, 1);

const mine = (table: string, rows: Row[]) => rows.map((row) => insert(table, { user_id: ME, ...row }));

/** Mia is preparing for her final exams. Everything about her is made up. */
export async function fillWithSamples() {
  emptyDatabase();
  insert("profiles", {
    id: ME,
    email: MY_EMAIL,
    display_name: "Mia",
    school_level: "8. Klasse AHS, Matura im Mai",
    learning_goal: "Quadratische Gleichungen sicher lösen",
    ui_language: session.locale,
    tutor_language: session.locale,
    consent_at: day(-14),
    onboarded_at: day(-14),
  });
  mine("subjects", [
    { id: MATHS, name: "Mathematik", color: "blue" },
    { id: ENGLISH, name: "Englisch", color: "yellow" },
    { id: HISTORY, name: "Geschichte", color: "brown" },
    { id: BIOLOGY, name: "Biologie", color: "green" },
  ]);
  mine("exams", [
    { subject_id: MATHS, title: "Mathe-Schularbeit", exam_date: calendarDay(5) },
    { subject_id: ENGLISH, title: "Englisch-Test Unit 5", exam_date: calendarDay(12) },
  ]);
  mine("study_plan_items", [
    { subject_id: MATHS, topic: "Satz von Vieta", planned_at: day(1, "16:00"), origin: "tutor" },
    { subject_id: ENGLISH, topic: "Reported Speech", planned_at: day(3, "17:30") },
    { subject_id: BIOLOGY, topic: "Zellatmung", planned_at: day(-4, "16:00"), status: "done", updated_at: day(-4) },
  ]);
  material();
  chats();
  call();
  knowledge();
  mine("credit_ledger", [
    { delta: 1, reason: "grant", created_at: day(-14, "18:02") },
    { delta: 5, reason: "purchase", created_at: day(-9, "15:20") },
    { delta: -1, reason: "reserve", voice_session_id: id(4, 2), created_at: day(-8, "17:00") },
    { delta: 1, reason: "refund", voice_session_id: id(4, 2), created_at: day(-8, "17:12") },
    { delta: -1, reason: "reserve", voice_session_id: CALL, created_at: day(-1, "17:05") },
  ]);
  adminSamples();
  await refreshKnowledgeSummary(ME);
}

/** A new account: first the consent, then the five questions, then an empty app. */
export function startFromScratch() {
  emptyDatabase();
  insert("profiles", { id: ME, email: MY_EMAIL, ui_language: session.locale, tutor_language: session.locale });
  mine("credit_ledger", [{ delta: 2, reason: "grant" }]);
}

function material() {
  const documents = [
    {
      id: SCRIPT,
      name: "Mathe Skriptum Kapitel 4.pdf",
      mime_type: "application/pdf",
      page_count: 12,
      subject_id: MATHS,
      topic: "Quadratische Gleichungen",
      summary: "Normalform, kleine Lösungsformel, Satz von Vieta und Scheitelform, mit Übungen.",
      created_at: day(-12),
      chunks: [
        [1, "4.1 Normalform", "Jede quadratische Gleichung lässt sich in die Normalform x² + px + q = 0 bringen. Dazu teilt man durch die Zahl vor x² und bringt alles auf eine Seite."],
        [3, "4.2 Kleine Lösungsformel", "Die Lösungen von x² + px + q = 0 sind −p/2 ± √((p/2)² − q). Beim Wurzelziehen entstehen zwei Vorzeichen, deshalb gibt es bis zu zwei Lösungen."],
        [5, "4.3 Satz von Vieta", "Für die Lösungen gilt x₁ + x₂ = −p und x₁ · x₂ = q. Damit prüft man Ergebnisse ohne Einsetzen."],
        [7, "4.4 Parabel und Scheitel", "Aus y = (x − d)² + e liest man den Scheitel S(d | e) direkt ab."],
      ] as const,
    },
    {
      id: id(2, 2),
      name: "Reported Speech Arbeitsblatt.jpg",
      mime_type: "image/jpeg",
      page_count: null,
      subject_id: ENGLISH,
      topic: "Reported Speech",
      created_at: day(-7),
      chunks: [[null, "Backshift", "Direct speech: I am tired. Reported speech: She said that she was tired. Present Perfect becomes Past Perfect, will becomes would."]] as const,
    },
    {
      id: id(2, 3),
      name: "Folien Revolution 1848.pptx",
      mime_type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      page_count: 18,
      subject_id: HISTORY,
      topic: "Revolution 1848",
      created_at: day(-10),
      chunks: [[4, "Wien im März 1848", "Am 13. März 1848 beginnt in Wien die Revolution. Metternich tritt zurück. Im Dezember wird Franz Joseph Kaiser."]] as const,
    },
    {
      id: id(2, 4),
      name: "Zellatmung Mitschrift.docx",
      mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      page_count: null,
      subject_id: BIOLOGY,
      topic: "Zellatmung",
      created_at: day(-6),
      chunks: [[null, "Ort und Ablauf", "Die Zellatmung findet zum größten Teil in den Mitochondrien statt. Aus Glucose und Sauerstoff entstehen Kohlendioxid, Wasser und ATP."]] as const,
    },
  ];
  for (const { chunks, ...document } of documents) {
    mine("documents", [{ size_bytes: 1_200_000, status: "ready", storage_path: `${ME}/documents/${document.id}`, chunk_count: chunks.length, ...document }]);
    mine(
      "document_chunks",
      chunks.map(([page, heading, content], index) => ({ document_id: document.id, chunk_index: index, page_start: page, page_end: page, heading, content })),
    );
  }
}

type Line = [role: "student" | "tutor", content: string, extra?: Row];

function chat(number: number, start: string, thread: Row, lines: Line[]) {
  const threadId = id(3, number);
  const end = plus(start, lines.length * 45);
  mine("chat_threads", [{ id: threadId, created_at: start, last_message_at: end, noted_until: end, ...thread }]);
  mine(
    "chat_messages",
    lines.map(([role, content, extra], index) => ({
      id: id(6, number * 100 + index),
      thread_id: threadId,
      role,
      content,
      mode: thread.mode,
      created_at: plus(start, index * 45),
      ...extra,
    })),
  );
}

function chats() {
  chat(1, day(-1, "15:10"), { title: "Warum hat x² = 49 zwei Lösungen?", mode: "socratic", subject_id: MATHS, document_ids: [SCRIPT] }, [
    ["student", "Warum hat x² = 49 zwei Lösungen? In meinem Skriptum steht ± und ich verstehe nicht, warum."],
    ["tutor", "Gute Frage, fangen wir klein an: Welche Zahl ergibt mit sich selbst multipliziert $49$?"],
    ["student", "7"],
    ["tutor", "Stimmt, $7 \\cdot 7 = 49$. Gibt es noch eine? Denk daran, was bei minus mal minus passiert."],
    ["student", "Ah, −7 auch, weil minus mal minus plus ist!"],
    [
      "tutor",
      "Genau, das hast du selbst gefunden. Deshalb steht in deinem Skriptum $x = \\pm 7$ [1]. Beim Wurzelziehen gehören immer beide Vorzeichen dazu.\n\nProbier es hier: $(x - 3)^2 = 4$. Was ist dein erster Schritt?",
      {
        citations: [
          { n: 1, documentId: SCRIPT, documentName: "Mathe Skriptum Kapitel 4.pdf", pageStart: 3, pageEnd: 3, heading: "4.2 Kleine Lösungsformel" },
        ],
      },
    ],
    ["student", "Wurzel ziehen, also x − 3 = 2"],
    ["tutor", "Fast! Eine Hälfte fehlt noch. Was hast du gerade über das Vorzeichen herausgefunden?"],
    ["student", "Achso, x − 3 = ±2, also 5 und 1"],
    ["tutor", "Perfekt: $x_1 = 5$ und $x_2 = 1$. Die Probe mit dem Satz von Vieta passt auch, denn ausmultipliziert steht da $x^2 - 6x + 5 = 0$, und\n\n$$5 + 1 = 6 \\qquad 5 \\cdot 1 = 5$$"],
  ]);
  chat(2, day(-3, "17:40"), { title: "Frag mich zu Reported Speech ab", mode: "quiz", subject_id: ENGLISH, document_ids: [id(2, 2)] }, [
    ["student", "Frag mich zu Reported Speech ab"],
    ["tutor", 'Los geht\'s. Setz in die indirekte Rede:\n\n*She said, "I am tired."*'],
    ["student", "She said that she was tired."],
    ["tutor", 'Genau, aus *am* wird *was*. Nächster Satz:\n\n*He said, "I have lost my keys."*'],
    ["student", "He said he has lost his keys."],
    ["tutor", 'Fast. *My* zu *his* stimmt. Aber aus dem Present Perfect wird Past Perfect: *He said he **had lost** his keys.*\n\nUnd jetzt:\n\n*They said, "We will call you tomorrow."*'],
    ["student", "They said they would call me the next day."],
    ["tutor", 'Sehr gut, sogar *tomorrow* hast du umgewandelt. Letzter Satz:\n\n*Tom asked, "Where do you live?"*'],
    ["student", "Tom asked where I lived."],
    ["tutor", "Richtig, und ohne *do*. Drei von vier, und den einen Fehler kennst du jetzt."],
  ]);
  mine(
    "quiz_answers",
    [true, false, true, true].map((correct, index) => ({ thread_id: id(3, 2), topic: "Reported Speech", question: `Satz ${index + 1}`, correct, created_at: plus(day(-3, "17:40"), 90 * (index + 1)) })),
  );
  chat(3, day(-6, "18:15"), { title: "Worum ging es 1848 in Wien?", mode: "explainer", subject_id: HISTORY, document_ids: [id(2, 3)] }, [
    ["student", "Worum ging es 1848 in Wien?"],
    [
      "tutor",
      "Kurz gesagt um Mitsprache und Freiheit. Die wichtigsten Stationen:\n\n- **13. März:** Demonstrationen in Wien, Metternich tritt zurück.\n- **Juli:** Der erste gewählte Reichstag tritt zusammen.\n- **September:** Die Bauern werden von den Lasten der Grundherrschaft befreit.\n- **Oktober:** Kaiserliche Truppen schlagen den Aufstand in Wien nieder.\n- **2. Dezember:** Franz Joseph wird Kaiser.\n\nWas davon hat deiner Meinung nach die Revolution überdauert?",
    ],
    ["student", "Die Befreiung der Bauern?"],
    ["tutor", "Genau, sie blieb auch nach der Niederlage bestehen. Das ist ein gutes Beispiel dafür, dass eine gescheiterte Revolution trotzdem etwas verändert."],
  ]);
}

function call() {
  const start = day(-1, "17:05");
  const seconds = 1452;
  mine("voice_sessions", [
    {
      id: CALL,
      request_id: id(7, 1),
      status: "ended",
      credit_state: "consumed",
      end_reason: "student_ended",
      subject_id: MATHS,
      document_ids: [SCRIPT],
      connected_seconds: seconds,
      created_at: start,
      started_at: plus(start, 4),
      last_heartbeat_at: plus(start, seconds),
      ended_at: plus(start, seconds),
    },
    {
      id: id(4, 2),
      request_id: id(7, 2),
      status: "failed",
      credit_state: "refunded",
      end_reason: "connection_failure",
      connected_seconds: 48,
      created_at: day(-8, "17:00"),
      started_at: day(-8, "17:00"),
      ended_at: day(-8, "17:12"),
    },
  ]);
  const turns = [
    ["tutor", "Hallo Mia! Letztes Mal hast du dich mit dem Vorzeichen bei der Wurzel beschäftigt. Wollen wir da weitermachen?"],
    ["student", "Ja, aber bitte mit der Lösungsformel, die brauche ich für die Schularbeit."],
    ["tutor", "Gern. Nimm x Quadrat minus sechs x plus fünf ist gleich null. Was ist hier p?"],
    ["student", "Sechs."],
    ["tutor", "Schau nochmal auf das Vorzeichen davor."],
    ["student", "Oh, minus sechs."],
    ["tutor", "Genau. In der Formel steht minus p Halbe. Was kommt da heraus?"],
    ["student", "Minus minus drei, also plus drei."],
    ["tutor", "Super, das ist die Stelle, an der es die meisten verwechseln. Und unter der Wurzel?"],
    ["student", "Neun minus fünf ist vier, die Wurzel ist zwei. Also fünf und eins!"],
    ["tutor", "Richtig, beide Lösungen. Wie kannst du das ohne Einsetzen prüfen?"],
    ["student", "Mit Vieta? Fünf plus eins ist sechs, aber da müsste minus p stehen, oder?"],
    ["tutor", "Ja, minus p ist sechs. Passt also. Vieta üben wir beim nächsten Mal. Wann willst du weitermachen?"],
    ["student", "Morgen um vier."],
    ["tutor", "Steht im Plan. Du hast heute das Vorzeichen in den Griff bekommen. Bis morgen!"],
  ];
  mine(
    "transcripts",
    turns.map(([role, content], index) => ({ voice_session_id: CALL, seq: index, role, content, created_at: plus(start, 10 + index * 12) })),
  );
  mine("session_summaries", [
    {
      id: CALL_SUMMARY,
      kind: "voice",
      source_id: CALL,
      status: "ready",
      title: "Quadratische Gleichungen mit der Lösungsformel",
      summary: "Du hast die kleine Lösungsformel sicher angewendet und den Vorzeichenfehler bei $p$ selbst bemerkt. Den Satz von Vieta hast du schon ausprobiert, den üben wir als Nächstes.",
      topics: ["Quadratische Gleichungen", "Satz von Vieta"],
      next_step: "Prüfe die Lösungen deiner letzten drei Aufgaben mit dem Satz von Vieta.",
      progress: [
        { subject_id: MATHS, topic: "Quadratische Gleichungen", score: 62, previous_score: 41 },
        { subject_id: MATHS, topic: "Satz von Vieta", score: 38, previous_score: null },
      ],
      created_at: plus(start, seconds + 5),
      updated_at: plus(start, seconds + 20),
    },
    {
      id: id(5, 2),
      kind: "chat",
      source_id: id(3, 2),
      status: "ready",
      title: "Reported Speech: Zeiten verschieben",
      summary: "Drei von vier Sätzen waren richtig. Der Backshift klappt gut, nur aus dem Present Perfect wird noch nicht automatisch das Past Perfect.",
      topics: ["Reported Speech"],
      next_step: "Wandle fünf Sätze mit *have* oder *has* in die indirekte Rede um.",
      progress: [{ subject_id: ENGLISH, topic: "Reported Speech", score: 54, previous_score: 47 }],
      created_at: day(-3, "17:52"),
      updated_at: day(-3, "17:52"),
    },
    {
      id: id(5, 3),
      kind: "chat",
      source_id: id(3, 3),
      status: "ready",
      title: "Revolution 1848 im Überblick",
      summary: "Du kennst jetzt die Stationen von März bis Dezember 1848 und weißt, was davon geblieben ist.",
      topics: ["Revolution 1848"],
      next_step: "Erkläre in drei Sätzen, warum Metternich zurücktreten musste.",
      progress: [{ subject_id: HISTORY, topic: "Revolution 1848", score: 57, previous_score: null }],
      created_at: day(-6, "18:30"),
      updated_at: day(-6, "18:30"),
    },
  ]);
}

function knowledge() {
  const topic = (subject_id: string, name: string, score: number, trend: string, practiced: number, counts: [number, number, number], previous?: number) => ({
    subject_id,
    topic: name,
    score,
    previous_score: previous ?? null,
    trend,
    correct_count: counts[0],
    incorrect_count: counts[1],
    session_count: counts[2],
    last_practiced_at: day(practiced),
  });
  mine("topic_mastery", [
    topic(MATHS, "Quadratische Gleichungen", 62, "practicing", -1, [6, 3, 3], 41),
    topic(MATHS, "Satz von Vieta", 38, "new", -1, [1, 1, 1]),
    topic(MATHS, "Terme vereinfachen", 88, "mastered", -9, [11, 1, 4], 81),
    topic(ENGLISH, "Reported Speech", 54, "learning", -3, [7, 4, 2], 47),
    topic(ENGLISH, "Conditional Sentences", 83, "mastered", -8, [9, 2, 3], 74),
    topic(HISTORY, "Revolution 1848", 57, "learning", -6, [2, 1, 1]),
    topic(BIOLOGY, "Zellatmung", 49, "learning", -4, [3, 3, 1]),
  ]);

  const note = (subject_id: string, name: string, type: string, content: string, extra: Row = {}) => ({ subject_id, topic: name, type, content, ...extra });
  const fromCall = { summary_id: CALL_SUMMARY };
  mine("study_notes", [
    note(MATHS, "Quadratische Gleichungen", "summary", "Die kleine Lösungsformel liefert bis zu zwei Lösungen. $p$ und $q$ liest du aus der Normalform ab, mit Vorzeichen.", fromCall),
    note(MATHS, "Quadratische Gleichungen", "mistake", "Beim Ablesen von $p$ geht das Minus verloren.", {
      ...fromCall,
      example: "Bei $x^2 - 6x + 5 = 0$ zuerst $p = 6$ gesagt, dann auf $p = -6$ verbessert.",
      occurrences: 2,
    }),
    note(MATHS, "Quadratische Gleichungen", "takeaway", "Minus $\\frac{p}{2}$ heißt: Vorzeichen umdrehen und halbieren.", fromCall),
    note(MATHS, "Satz von Vieta", "summary", "$x_1 + x_2 = -p$ und $x_1 \\cdot x_2 = q$. Damit prüfst du beide Lösungen im Kopf."),
    note(MATHS, "Satz von Vieta", "open_question", "Wie findet man mit Vieta die Lösungen, ohne die Formel zu benutzen?", fromCall),
    note(MATHS, "Terme vereinfachen", "summary", "Klammern auflösen, gleichartige Glieder zusammenfassen, ausklammern: sitzt."),
    note(MATHS, "Terme vereinfachen", "takeaway", "Ein Minus vor der Klammer dreht jedes Vorzeichen darin um.", { edited_at: day(-9) }),
    note(ENGLISH, "Reported Speech", "summary", "In der indirekten Rede rutscht die Zeit eine Stufe zurück: *is* wird *was*, *will* wird *would*.", { summary_id: id(5, 2) }),
    note(ENGLISH, "Reported Speech", "mistake", "Das Present Perfect bleibt stehen, statt zum Past Perfect zu werden.", {
      summary_id: id(5, 2),
      example: "*He said he has lost his keys* statt *had lost*.",
    }),
    note(ENGLISH, "Reported Speech", "takeaway", "Auch Zeitangaben ändern sich: *tomorrow* wird *the next day*.", { summary_id: id(5, 2) }),
    note(ENGLISH, "Conditional Sentences", "summary", "Alle drei Typen sitzen. Im If-Satz steht nie *would*."),
    note(HISTORY, "Revolution 1848", "summary", "Im März 1848 tritt Metternich zurück, im Oktober wird der Aufstand in Wien niedergeschlagen, im Dezember wird Franz Joseph Kaiser.", { summary_id: id(5, 3) }),
    note(HISTORY, "Revolution 1848", "takeaway", "Die Bauernbefreiung hat die Niederlage der Revolution überdauert.", { summary_id: id(5, 3) }),
    note(BIOLOGY, "Zellatmung", "summary", "Aus Glucose und Sauerstoff werden Kohlendioxid, Wasser und ATP. Der größte Teil läuft in den Mitochondrien ab."),
    note(BIOLOGY, "Zellatmung", "mistake", "Glykolyse und Citratzyklus werden verwechselt.", { example: "Die Glykolyse läuft im Zellplasma ab, nicht im Mitochondrium." }),
  ]);

  const card = (subject_id: string, name: string, due: number, question: string, answer: string, extra: Row = {}) => ({
    subject_id,
    topic: name,
    question,
    answer,
    due_at: day(due, "06:00"),
    ...extra,
  });
  mine("flashcards", [
    card(MATHS, "Quadratische Gleichungen", 0, "Wie lautet die kleine Lösungsformel?", "$x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}$", fromCall),
    card(MATHS, "Quadratische Gleichungen", 0, "Was ist $p$ in $x^2 - 6x + 5 = 0$?", "$p = -6$, das Minus gehört dazu.", fromCall),
    card(MATHS, "Satz von Vieta", 0, "Was ergibt $x_1 \\cdot x_2$ nach dem Satz von Vieta?", "$q$", fromCall),
    card(ENGLISH, "Reported Speech", -1, "Setz in die indirekte Rede: *\"I have lost my keys.\"*", "He said he **had lost** his keys.", { summary_id: id(5, 2) }),
    card(HISTORY, "Revolution 1848", -1, "Wer trat am 13. März 1848 zurück?", "Staatskanzler Metternich.", { summary_id: id(5, 3) }),
    card(ENGLISH, "Reported Speech", 2, "Was wird in der indirekten Rede aus *tomorrow*?", "*the next day*", { summary_id: id(5, 2), box: 2 }),
    card(MATHS, "Terme vereinfachen", 9, "Vereinfache $3a - (2a - b)$.", "$a + b$", { box: 4 }),
    card(BIOLOGY, "Zellatmung", 1, "Wo läuft die Glykolyse ab?", "Im Zellplasma."),
    card(BIOLOGY, "Zellatmung", 3, "Welche Stoffe entstehen bei der Zellatmung?", "Kohlendioxid, Wasser und ATP.", { box: 2 }),
  ]);
}

/** For the look at the admin page. The numbers are examples, not measurements. */
function adminSamples() {
  const others = [
    { id: id(8, 1), email: "jonas@lernbuddy.demo", display_name: "Jonas", credits: 2 },
    { id: id(8, 2), email: "sara@lernbuddy.demo", display_name: "Sara", credits: 0 },
  ];
  for (const { credits, ...profile } of others) {
    insert("profiles", profile);
    if (credits > 0) insert("credit_ledger", { user_id: profile.id, delta: credits, reason: "grant" });
  }
  const addUsage = (kind: string, provider: string, model: string | null, input_tokens: number, output_tokens: number, est_cost_usd: number, voice_seconds = 0) =>
    insert("usage_events", { user_id: ME, kind, provider, model, input_tokens, output_tokens, est_cost_usd, voice_seconds, created_at: day(-1) });
  addUsage("voice", "elevenlabs", null, 0, 0, 2.31, 1452);
  addUsage("voice", "elevenlabs", null, 0, 0, 3.94, 2510);
  addUsage("chat", "gemini", "gemini-3.8-flash", 412_000, 31_400, 0.8535);
  addUsage("notes", "gemini", "gemini-3.5-flash-lite", 38_500, 6_100, 0.0268);
  addUsage("embedding", "gemini", "gemini-embedding-2", 22_700, 0, 0.0045);
}
