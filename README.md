# Lernbuddy

A German/English AI tutor for students. Chat is free, a voice call costs one credit and lasts up to 60 minutes. The tutor reads the student's own material, writes study notes and flashcards after every session, and keeps a light study plan.

**[Click through the demo](https://xmaxqx.github.io/lernbuddy/)**: the app's real pages with a made-up student, running completely in the browser. A free AI can answer in the chat, calls are scripted, nothing is saved, and the yellow button leads to the start page, onboarding and the admin page. More under [The demo website](#the-demo-website).

**Read [Before you launch](#before-you-launch) first if real students are going to use this.** Google and ElevenLabs don't allow apps for under-18s without further steps, so the app asks for a minimum age of 18 as it is.

## Try it without any API key

You need Node.js 22 or newer and Docker.

```bash
npm install
npm run db:start            # local Supabase; prints a publishable and a secret key
cp .env.example .env.local  # then fill in the lines below
npm run dev                 # http://localhost:3000
```

```ini
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=   # from db:start
SUPABASE_SECRET_KEY=                    # from db:start
ADMIN_EMAILS=you@example.com            # may open /admin
AI_PROVIDER=mock
EMBEDDING_PROVIDER=mock
VOICE_PROVIDER=mock
CREDITS_STUB_PURCHASES=true
CRON_SECRET=anything
```

Sign-in e-mails land in the local inbox at <http://127.0.0.1:54324>. Answers and calls are scripted in this mode and say so; everything around them is real: uploads, credits, the clock, reconnecting, notes, flashcards, plan. During a demo call the browser console has `lernbuddyCall.drop()` (connection lost), `.silence()` and `.goodbye()`.

`VOICE_SESSION_SECONDS=360` makes a call six minutes long, so the 5-minute notice, the wrap-up and the end take a few minutes to see instead of an hour.

## Real AI

| What | Setting | Key |
| --- | --- | --- |
| Chat, notes, reading photos, free of charge | `AI_PROVIDER=free-router` | `GROQ_API_KEY` from [Groq](https://console.groq.com/keys); more under [the free router](#the-free-router) |
| the same with Gemini | `AI_PROVIDER=gemini` | `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/apikey), with billing on: in the EU, Google requires the paid tier for apps |
| the same with Claude | `AI_PROVIDER=anthropic` | `ANTHROPIC_API_KEY` from the [Claude Console](https://platform.claude.com) |
| Search in uploaded material | `EMBEDDING_PROVIDER=gemini` or `mistral` | `GEMINI_API_KEY`, or `MISTRAL_API_KEY` from [Mistral](https://console.mistral.ai) |
| Calls | `VOICE_PROVIDER=gemini-live` | the same `GEMINI_API_KEY`, and `VOICE_TOOL_SECRET` (`openssl rand -hex 32`) |
| Calls with ElevenLabs instead | `VOICE_PROVIDER=elevenlabs` | `ELEVENLABS_API_KEY`, see [below](#calls-with-elevenlabs) |

**`npm run check:live` tries all of it out** with the app's own code and says what works: database, every chat model, search, a one-minute test call with microphone, tools and a dropped connection, payments, bot protection and e-mail. It costs a few cents. With `-- --env=.env.live` it checks the settings for your website instead of `.env.local`.

Models and list prices are in `src/lib/ai/models.ts`. Changing the embedding provider later means uploading all documents again, because vectors of two models can't be compared.

### The free router

`src/lib/ai/free-router.ts` asks one provider after the other until one answers:

1. **Groq**: `qwen/qwen3.8-27b` (also reads photos), then `openai/gpt-oss-120b`, then `openai/gpt-oss-20b`
2. **Cerebras** and **Cloudflare Workers AI**, if their keys are set
3. **a paid model** (Gemini or Mistral), only with `PAID_FALLBACK_ENABLED=true` and only up to `PAID_FALLBACK_DAILY_USD` a day

It moves on after a limit, a server error or 8 seconds without a first word, and leaves a provider alone for as long as that provider asks. `/admin` shows who answered how often and what it cost.

**The free plans are small.** Their limits count for the whole app: Groq allows 100 requests per model and day ([limits](https://console.groq.com/docs/rate-limits)), Cloudflare's free allowance covers about 65 more, and Cerebras only has a trial credit. That is about 200 to 350 messages a day for all students together, with notes and photos counting, too. For more, set `GROQ_PLAN=developer` after upgrading (about $0.001 a message) or switch on the paid fallback.

Switch on **Zero Data Retention** in Groq's [data controls](https://console.groq.com/settings/data-controls). Never add Gemini's free tier, OpenRouter's `:free` models, Mistral's free mode or Kilo Gateway to the router: they may train on what students write.

### How documents are read

1. Text in a PDF is taken out in the browser before the upload, at no cost.
2. Pages without text (scans) and photos go through text recognition on the server ([Tesseract](https://github.com/naptha/tesseract.js), German and English), also at no cost.
3. What it can't read well, such as handwriting, formulas and dark photos, goes to a model that can see: Groq, then the others in the order above. After three tries the background job goes on later, from the page where it stopped.

### Calls with Gemini Live

The browser talks to Google directly (`gemini-live-1`), with a token our server mints for this one call. Prompt, tools, voice and model are locked into the token, so the API key and the instructions never reach the browser.

- **Tools** (`search_materials`, `read_notes`, `save_plan`, `switch_mode`): the browser passes the tutor's request on to `/api/voice/tools/…`, which checks the student's sign-in and a token signed with `VOICE_TOOL_SECRET`.
- **The time limit** is the lifetime of the token, because Google offers no way to hang up from a server. The first token lasts 5½ minutes, the next one until the end of the call. That way nobody can talk for an hour, claim that the call never connected and get the credit back.
- **Dropped connections**: Google remembers the conversation for an hour. Short gaps close by themselves, longer ones stop the clock.
- **Silence** isn't sent. The microphone pauses after 1.5 seconds without speech.
- **Memory**: Google bills every turn with everything it still remembers, so the window is kept small (`GEMINI_LIVE_CONTEXT_TOKENS`). Every four minutes the tutor gets the recent conversation in writing, which costs next to nothing.

### Calls with ElevenLabs

A script creates and updates the ElevenLabs agent: prompt, the four tools, turn-taking, privacy settings, the 65-minute limit and the post-call webhook. There is nothing to click together in their dashboard.

1. Create an [API key](https://elevenlabs.io/app/settings/api-keys). A credit quota on the key caps what can go wrong.
2. Set `ELEVENLABS_API_KEY` and `VOICE_TOOL_SECRET` (`openssl rand -hex 32`).
3. Run `npm run voice:setup` and copy the `ELEVENLABS_AGENT_ID` and `ELEVENLABS_WEBHOOK_SECRET` it prints.
4. It also lists German voices with audio samples. For another one, set `ELEVENLABS_VOICE_ID` and run it again.

ElevenLabs has to reach your app for the tools (search material, read notes, save plans, switch mode by voice). On your own computer, open a tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
npm run voice:setup -- --url https://<name>.trycloudflare.com
```

Without a tunnel calls still work, just without these tools. Run the script again after changing `src/lib/voice/agent.ts`, and with your real address after deploying. `--dry-run` only shows what it would send.

## Payments

Packs and prices are in `src/lib/credit-packs.ts`: 1 credit for €4.99, 5 for €19.99, 10 for €34.99. They are final prices, with VAT inside if you charge any.

1. The student picks a pack and asks for the credits right away (needed because of the 14-day right to withdraw). The server writes the order into `purchases` and opens Stripe's payment page.
2. Stripe's signed message to `/api/stripe/webhook` adds the credits with `addCredits()`, reason `purchase` and the event id as key. A message that comes twice counts once. The browser is never asked whether somebody paid.
3. The student gets a confirmation by e-mail, with the withdrawal instructions the law asks for. Invoices are in Stripe's customer portal, linked on the credits page.
4. A refund in the Stripe dashboard takes the credits back that were bought with it, as far as they are still there. For part of the money, part of the credits.

To try it out, take the test keys from the [Stripe dashboard](https://dashboard.stripe.com/test/apikeys), run `stripe listen --forward-to localhost:3000/api/stripe/webhook`, copy the `whsec_…` it prints, and pay with card 4242 4242 4242 4242. Without Stripe keys nothing is for sale, and admins can still grant credits in `/admin`.

## Protection against abuse

| | per student | per internet connection |
| --- | --- | --- |
| Chat | 15 messages a minute, 300 a day | 150 a minute |
| Material | 5 files in 10 minutes, 50 a day | 50 in 10 minutes |
| Calls | 3 starts in 10 minutes | 30 in 10 minutes |

- A connection may do ten times as much as one student, because a whole class shares the address of its school. Addresses are only kept as a keyed hash and for an hour at most. The numbers are in `src/lib/rate-limit.ts`, the daily ones are settings.
- **[Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile)** checks for bots at sign-in (Supabase verifies that itself, see the setting *Attack Protection* there) and once more with the first message of a new account.
- **Uploads** are recognised by their content, not by their name: a web page called `notes.pdf` is refused before anything reads it.
- **Security headers** are in `next.config.ts`. The Content Security Policy is made in `src/proxy.ts` for every page, because each one gets its own nonce.

## The demo website

`demo/` runs the pages, server actions and API routes of `src/` in the browser: the database is a few arrays, and `demo/vite.config.ts` lists what replaces the server. Nothing in `src/` knows about it.

With the first chat message the demo asks who should answer:

- **A real AI**, with the app's real prompts. A static website can't keep an API key secret, so this uses the free models of [Kilo Gateway](https://kilo.ai/docs/gateway/authentication), which need none: 200 requests an hour per visitor, answers after about four seconds, photos only when one of the models that can read them is available. Kilo and the makers of the models may store the messages and train on them, and Kilo's terms ask for a minimum age of 18. That is why visitors have to agree first. The models are listed in `demo/server/free-ai.ts`.
- **A script**: one prepared lesson on quadratic equations. Nothing leaves the browser.

```bash
npm run demo:dev     # http://localhost:5173
npm run demo:build   # static files in demo-dist/
```

`.github/workflows/demo.yml` builds it on every push to `main` and puts it on the `gh-pages` branch. GitHub serves that branch as a website once it is chosen under Settings → Pages. That needs a public repository or a paid GitHub plan.

## Deploy

1. **Supabase.** Create a project in an EU region, then:

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```

   This creates all tables, rules and the private `uploads` bucket. Take the URL, the publishable and the secret key from *Project Settings → API Keys*.

2. **Sign-in** (*Authentication* in the Supabase dashboard).
   - *URL Configuration*: your address as Site URL, and `https://your-address/**` as redirect URL.
   - *Emails → SMTP*: connect a mail provider such as Resend or Brevo. Without one, Supabase only writes to members of your own team, twice an hour ([docs](https://supabase.com/docs/guides/auth/auth-smtp)).
   - *Emails → Templates*: paste `supabase/templates/login.html` into both **Confirm signup** and **Magic link**. The app asks for the six-digit code in it.
   - Leave **Confirm email** on. Admin rights hang on the address, so the app refuses them while it is off.
   - *Google*, optional: create an OAuth client in the [Google Cloud console](https://console.cloud.google.com/apis/credentials) with the redirect address `https://<ref>.supabase.co/auth/v1/callback` and enter it under *Providers*. The button on the login page appears by itself after about five minutes.

3. **The app.** Any host that runs Next.js works. On Vercel: import the repository, pick a function region near your database, and add the variables from `.env.example`. `NEXT_PUBLIC_*` values are built in, so redeploy after changing them. Set `NEXT_PUBLIC_APP_URL` to the final address, and new values for `CRON_SECRET` and `VOICE_TOOL_SECRET`. Leave `CREDITS_STUB_PURCHASES` at `false`: it gives credits away.

4. **Voice.** `npm run voice:setup -- --url https://your-address`, then put the two printed values into your host's settings.

5. **Background work.** Something has to call `/api/cron/jobs` every minute with `Authorization: Bearer <CRON_SECRET>`. It closes calls nobody came back to, writes missing notes and retries failed jobs. `supabase/snippets/cron.sql` sets this up inside Supabase, whatever your host allows (Vercel's free plan only offers daily jobs).

6. **Try it for real**: sign in, upload a scanned page, ask about it, make a short call, switch the mode by voice, hang up, read the notes, look at the costs in `/admin`.

## Before you launch

I'm not a lawyer; these are the points to settle with one.

- **Under-18s.** Google's [Gemini API terms](https://ai.google.dev/gemini-api/terms) rule out apps directed at or likely to be used by minors. ElevenLabs' [use policy](https://elevenlabs.io/use-policy) does the same unless they approve it in writing. That covers most school students. The realistic way there: `AI_PROVIDER=anthropic` ([allows it with safeguards](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors)) and `EMBEDDING_PROVIDER=mistral` (13+, parental consent) for chat, written approval from ElevenLabs for calls, a consent step for parents, and only then a lower `NEXT_PUBLIC_MIN_AGE`.
- **GDPR.** Sign data processing agreements with Supabase, your host, the AI providers, ElevenLabs and your mail provider. Fill in `NEXT_PUBLIC_OPERATOR` and `NEXT_PUBLIC_CONTACT_EMAIL`, and have the privacy page checked. Austria and Germany also require an imprint, which isn't part of the app.
- **EU AI Act.** The Commission's [examples](https://ai-act-service-desk.ec.europa.eu/en/education-and-vocational-training) treat apps for informal learning without certificates as not high-risk. A school that used the scores for grades or admission would change that.

## What it costs

| | about |
| --- | --- |
| A 60-minute call with Gemini Live | **$1 to $4, measure it before you set prices.** The sound alone is $0.94 at Google's list prices. But [every turn is billed with everything still in memory](https://aistudio.google.com/docs/live-api/best-practices), and others have measured $3.59 for an hour. |
| A 60-minute call with ElevenLabs | $5 plus the language model ($0.08 a minute, silence over 10 seconds almost free) |
| An answer in the chat | nothing on the free plans, $0.001 on Groq's developer plan, $0.002 with the paid fallback |
| Notes after a session, a scanned page | well under 1 cent |

Estimated from list prices of 26 December 2026. `/admin` shows the last 30 days by model, how long students and tutor spoke, and what a call really cost on average: counted from the tokens Google reports, or the amount ElevenLabs sends afterwards.

A document can have up to 500 pages, 60 of them scanned.

## How credits and calls work

The database decides, not the browser (`supabase/migrations/*_credits_and_voice.sql`, tests in `tests/db/credits.test.ts`).

- `credit_ledger` is append-only, even for the server. The balance is the sum. Unique constraints per call and reason make retries and double clicks harmless.
- A call reserves a credit, and uses it at a normal end. It comes back if the call never connected, or broke off in the first 3 minutes because of the connection or the provider. Hanging up early uses it, after a confirmation.
- Browsers report every 15 seconds. Only connected time counts. After a drop the clock stands still for up to 10 minutes; reconnecting continues the same call, with what was said so far.
- At 5 minutes the tutor gives a notice, at 2 it wraps up, at 60:00 it says goodbye. The server refuses anything after that, and so does the voice provider a moment later (Gemini: the token has run out; ElevenLabs: 65-minute limit).
- Before a refund the server asks ElevenLabs how long the call really was. Google can't be asked, so tokens are short as long as a refund is possible, and all pauses of a call together may take 30 minutes at most.

## Decisions

Where the spec left room or contradicted itself:

- **Planning questions.** Section 7 says "one or two" after a session and "at most one per touchpoint". The stricter one won. "Not now" silences that question for 7 days and all others for half a day.
- **Confirmation before hanging up** shows whenever more than 2 minutes are left, not only in the first 3, because the credit is gone either way.
- **Sign-in by code**, with a link in the same e-mail. Links alone fail when the mail app opens them in another browser, which is normal on phones.
- **Mastery is calculated, not guessed by a model**: from right and wrong answers and the tutor's rating of explanations. A first session can't pass 75, "mastered" takes 80 or more in at least two sessions.
- **Notes you edited are never overwritten.** New observations are added next to them.
- **The knowledge profile** given to the tutor is put together from the rows without a model, so a deleted note is gone from it at once.
- **A chat session** ends with "Done", by leaving, or after 30 idle minutes, and gets notes from the second message on. Coming back within 2 hours continues the same summary.
- **Search** compares all chunks of one student exactly instead of using an approximate index. At a few thousand chunks per student that is fast and misses nothing.
- **Uploads** go straight from the browser to private storage, past the request size limits of serverless hosts, and are checked again by content on the server.
- **ElevenLabs keeps no audio** and deletes transcripts after 30 days, or when the student deletes the account.
- **No dark mode, no e-mail reminders** in v1.

## Known limits

- The prompts for chat, grading and notes were tried out with a free model (Nemotron 3.5 Super, through the demo). Gemini, Claude, reading scanned PDFs and real calls have not been tested: there were no API keys while this was built. Their requests were checked against the official schemas and a stand-in server.
- A student who cuts the connection on purpose within 3 minutes gets the credit back every time, as the spec asks. The log shows it (`voice.ended`, `"credit":"refunded"`).
- If the student says nothing for about 10 minutes, ElevenLabs hangs up. The app treats that like a lost connection.
- Hanging up a call from the server needs ElevenLabs' enterprise monitoring (`ELEVENLABS_MONITORING`). Without it, a modified browser could talk until the 65-minute limit of the connection.

## Code

| | |
| --- | --- |
| `src/app` | pages, API routes, server actions |
| `src/components` | screens, by feature |
| `src/lib/tutor` | system prompt, modes, retrieval, citations |
| `src/lib/voice` | `VoiceProvider` interface, Gemini Live, ElevenLabs and demo provider, call life cycle. A new provider needs one file here and one in `src/components/call/transports` |
| `src/lib/documents` | parsing, OCR, chunking |
| `src/lib/notes`, `src/lib/coach` | notes job, mastery, plan suggestions, next step |
| `src/i18n/messages` | all texts, German next to English |
| `supabase/migrations` | tables, Row Level Security, credit and call functions |

```bash
npm run check      # types, lint, tests (no Docker needed, the database runs in memory)
npm run db:reset   # empty local database, all migrations again
npm run db:types   # after changing a migration
```

Logs are one JSON object per line (`credits.*`, `voice.*`, `jobs.*`, `account.*`), without message texts or e-mail addresses.
