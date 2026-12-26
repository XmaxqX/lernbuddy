# Opening Lernbuddy to 13 to 17-year-olds

`NEXT_PUBLIC_MIN_AGE=18` stays until every step here is done. The reason isn't the app, it's the companies behind it. Facts are from 26 December 2026. I'm not a lawyer, so take this list to one.

## What stands in the way

| | Under 18? |
| --- | --- |
| Google Gemini and Gemini Live | **No.** The [terms](https://ai.google.dev/gemini-api/terms) rule out apps "likely to be accessed by individuals under the age of 18". That hits calls, search and the paid fallback. |
| ElevenLabs | **No**, unless they [approve it in writing](https://elevenlabs.io/use-policy). |
| Groq, Cerebras, Cloudflare Workers AI | Processed in the USA, terms not checked for minors. Not needed below. |
| Mistral | **Yes, with a parent's consent.** The [commercial terms](https://legal.mistral.ai/terms/commercial-terms-of-service) forbid data of children under 13 or under the age of digital consent, and use by minors without legally adequate consent of a parent. Data stays [in the EU by default](https://docs.mistral.ai/admin/monitor-comply/privacy-data-controls), and what goes through the API isn't used for training. |
| Soniox (speech to text) | **Only with a separate agreement.** Their [terms](https://soniox.com/policies/terms-of-service) say that children's information may need additional written terms. EU region [on request](https://soniox.com/europe). |
| Azure Speech (voices) | No rule against it in the documents for speech that I found. Data [stays in the region](https://learn.microsoft.com/azure/ai-services/speech-service/regions) you choose. Ask Microsoft. |
| LiveKit | Nobody to ask if it runs on your own server: it is [open source](https://docs.livekit.io/llms.txt). |

And the law: a child can only agree to data processing by itself from **14 in Austria** ([§ 4(4) DSG](https://www.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40212006/NOR40212006.html)) and from **16 in Germany** ([Art. 8 GDPR](https://www.wko.at/dsgvo4kmu/einwilligung-verarbeitung-personenbezogener-daten)). Because of Mistral's terms, the simple rule is: **parents agree for everybody under 18.**

## Step 1: chat without calls

Most of this exists already.

```ini
EU_MINOR_SAFE=true          # chat, notes and photos only go to Mistral
EMBEDDING_PROVIDER=mistral  # the app refuses Gemini together with EU_MINOR_SAFE
MISTRAL_API_KEY=…           # a paid plan. The free mode may train on what students write
VOICE_PROVIDER=off          # no calls, and nothing for sale
```

- [ ] Search has to be rebuilt once, because vectors of two models can't be compared. In Supabase's SQL editor, for all documents:

  ```sql
  update documents set status = 'uploaded';
  select jobs_enqueue('ingest_document', user_id, id) from documents;
  ```
- [ ] For a guarantee that nothing is computed outside the EU, set Mistral's [European address](https://the-decoder.com/mistral-now-offers-eu-data-processing-and-priority-access-but-both-come-with-important-limits/) `https://api.eu.mistral.ai/v1` as `baseURL` in `src/lib/ai/free-router.ts` and `embeddings.ts`. Ask for [zero data retention](https://docs.mistral.ai/admin/monitor-comply/zero-data-retention).
- [ ] Chat isn't free any more: about $0.001 an answer. Lower `CHAT_DAILY_LIMIT` or let schools pay.
- [ ] Turnstile and Stripe see data of minors, too. Turnstile can go (leave the keys empty), Stripe only ever sees the parents, see below.

The privacy policy changes by itself with these settings.

## Step 2: parents agree

Today there is a tick box ("Wenn ich unter 18 bin, sind meine Eltern einverstanden"), which shows up as soon as the minimum age is below 18. That proves nothing. To build:

1. **Ask for the birthday** first, before anything is stored. Under 13: stop, and keep nothing. Keep the year only.
2. **Ask for a parent's e-mail address.** The account exists but stays closed: no chat, no upload.
3. **Write to the parent**: what Lernbuddy is, which companies are involved, link to the privacy policy, two buttons (*I agree*, *I don't*). The link works once and for 7 days.
4. **Make sure it's a parent.** An e-mail address alone is weak. Better: a second confirmation a day later, or a payment of a few cents by card. The law asks for "reasonable efforts", so let the lawyer decide.
5. **Store the proof**: a table `parental_consents` (student, parent's address, version of the text, sent, agreed, withdrawn), written only by the server, like `purchases`.
6. **Let parents change their mind**: every e-mail has a link that closes and deletes the account.
7. **At 18** (or at 14 in Austria for consent, if the lawyer agrees) the student takes over.

| Where | What |
| --- | --- |
| `supabase/migrations` | table above, `profiles.birth_year`, status `waiting_for_parent` |
| `src/lib/api.ts` | `requireConsent()` also asks for the parents. Every route goes through it already |
| `src/components/welcome/consent.tsx` | birthday and the parent's address |
| `src/app/(legal)/eltern/[token]` | the page behind the link, works without an account |
| `src/lib/mail.ts` | sends it |
| `src/lib/legal/privacy.ts` | a version in simpler words, plus a part for parents |

**Money.** Contracts with minors are mostly void without their parents. Sell to the parents: they get a link by e-mail, pay on Stripe's page, and the credits land on the student's account. `purchases` then needs the parent's address for the confirmation and for withdrawals.

## Step 3: calls again, without Google

```
phone ──WebRTC──> LiveKit server ──> agent (Node.js)
                  your VM, Frankfurt    ├─ hears:  Soniox (EU region)
                                        ├─ thinks: Mistral
                                        ├─ speaks: Azure Neural Voices (germanywestcentral)
                                        └─ tools:  /api/voice/tools/… of this app
```

Simpler to sign: LiveKit's [Mistral plugin for Node.js](https://socket.dev/npm/package/@livekit/agents-plugin-mistralai) also hears and speaks. Then Mistral is the only company in a call, with terms you have checked already. Try its German voice first.

What the swap touches. Credits, clock, reconnecting, notes and screens stay as they are:

| | |
| --- | --- |
| `src/lib/voice/livekit.ts` | implements `VoiceProvider`: `connect()` makes a room and a token for the time that is left, `getCall()` reads length and transcript from the agent, `hangUp()` deletes the room (Google can't do that, so this is also safer), `deleteCall()` has nothing to delete |
| `src/lib/voice/provider.ts`, `types.ts`, `env.ts` | `livekit` as a new id, its price per minute |
| `src/components/call/transports/livekit.tsx` | implements the transport like the two next to it: connect, mute, transcript, who is speaking |
| `agent/` | new and small: reads prompt and mode from the room's metadata, calls the tools with the header `x-lernbuddy-secret` (`VOICE_TOOL_SECRET`, supported today), lets itself be interrupted |
| `src/lib/security-headers.ts` | `wss://` address of your LiveKit server |
| `src/lib/legal/processors.ts` | the new companies |

New settings: `VOICE_PROVIDER=livekit`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `SONIOX_API_KEY`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`.

- [ ] Your own server means updates, monitoring and somebody who gets up when it is down.
- [ ] Measure delay (under a second from the last word to the first) and cost per hour with real calls, before you set prices.

## Step 4: safety for younger students

- [ ] What the tutor does when somebody writes about self-harm, abuse or fear: no lesson, short and warm, with numbers such as 147 (Rat auf Draht, Austria) and 116 111 (Nummer gegen Kummer, Germany). Have the text checked by people who work with teenagers, and test it with every model.
- [ ] A way to report an answer, and somebody who reads the reports.
- [ ] Data protection impact assessment again, now with children in it.
- [ ] Look for new EU rules on minors and AI before you start. They are being worked on.

## The switch

1. Steps 1, 2 and 4 are live and checked, contracts are signed.
2. `NEXT_PUBLIC_MIN_AGE=13`, terms and privacy policy updated, deploy.
3. Start with one class whose school and parents know you.
4. Calls (step 3) only after that.
