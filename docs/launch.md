# Launching Lernbuddy

From the code to a website that takes money, in the order that saves time. Steps with **you** in front need your accounts, your money or your signature, so nobody can do them for you.

I'm not a lawyer or a tax adviser. Facts are from 26 December 2026, with links to check them.

## What it costs before the first student

| | |
| --- | --- |
| Supabase Pro | $25 a month. The free plan has [no backups](https://supabase.com/docs/guides/platform/backups), and the privacy policy promises that they are gone after 7 days. |
| Vercel Pro | $20 a month per person. The free plan is only for [personal or non-commercial use](https://vercel.com/legal/terms). On the free plan and during the Pro trial, Vercel may also use your content to train AI, so pay for Pro before the first student signs up. |
| Domain | about €10 to €20 a year |
| Stripe | [1.5% + €0.25](https://support.stripe.com/questions/pricing-updates-for-businesses-based-in-the-european-economic-area-(eea)) per payment with a normal European card, plus 0.4% for the invoice |
| Google | what the calls use, see [prices](#check-the-prices-first) |
| Groq, Turnstile, Brevo or Resend | nothing at the start |

### Check the prices first

After Stripe's share, a call in the 10-pack brings in about €3.42. An hour with Gemini Live costs $1 to $4: Google bills everything that is still in memory with every turn, and others measured $3.59. If most students talk for the full hour, the 10-pack can lose money. Make five real calls of different lengths, look at the average in `/admin`, and only then decide. Prices are in `src/lib/credit-packs.ts`.

## 1. Start now, because it takes time

- [ ] **You: register the business.** Selling credits is a trade. In Austria "Dienstleistungen in der automatischen Datenverarbeitung und Informationstechnik" is a [free trade](https://www.wko.at/oe/information-consulting/unternehmensberatung-buchhaltung-informationstechnologie/it-dienstleistung/unternehmensgruendung): no exam, registered online or at the Wirtschaftskammer. Ask there whether it covers an AI tutor.
- [ ] **You: ask about VAT.** Up to [€55,000 a year](https://www.usp.gv.at/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/weitere-steuertatbestaende-und-befreiungen/kleinunternehmen.html) you don't have to charge any. Two traps: services you buy from abroad (Google, Vercel, Supabase) [still carry Austrian VAT](https://www.wko.at/tirol/steuern/kleinunternehmerregelung-umsatzsteuer) that you owe, and sales to other EU countries have rules of their own.
- [ ] **You: have the texts checked.** Imprint, privacy policy, terms and withdrawal are complete drafts (`src/lib/legal`), written for an operator in Austria. Take these questions along:
  - Does the app need a [data protection impact assessment](https://www.wko.at/dsgvo4kmu/datenschutz-folgenabschaetzung)? With AI that estimates what people know, probably yes. A record of processing activities is needed in any case.
  - AI Act, Article 50: people are told that they talk to an AI (footer, chat, first sentence of a call). Generated content also has to be [marked in a machine-readable way](https://www.kertos.io/blog/ki-kennzeichnungspflicht). Google does that for the voice ([SynthID](https://deepmind.google/models/gemini-audio/)). Chat answers have no such mark.
  - Is the app still "informal learning" and so not high-risk? A school that uses the scores for grades would change that.
- [ ] **You: buy the domain.**

## 2. Database and sign-in: Supabase

- [x] The project **lernbuddy** in **Frankfurt (`eu-central-1`)**, on the free plan, with all tables and rules. Set up on 26 December 2026, address `https://tjywckuriaigkwbbwqhg.supabase.co`.
- [ ] **You:** *Project Settings → Integrations → GitHub*: choose this repository, enter `.` as working directory, switch on **Deploy to production** for `main` and leave *Automatic branching* off. From then on every merge brings new tables into the project by itself. This also works on the free plan.
- [ ] *Authentication → URL Configuration*: Site URL `https://your-address`. The list of redirect URLs can stay empty.
- [ ] *Authentication → Emails → SMTP*: the mail provider from step 4. Until then Supabase sends an English e-mail with a link instead of a code, only a few an hour and [only to members of your Supabase team](https://supabase.com/docs/guides/auth/auth-smtp). That is enough to try the app yourself: open the link in the browser you asked for it with.
- [ ] When these are done, remove the `//` from the last block in `supabase/config.jsonc` and enter your address there. With the next merge Supabase takes over our e-mail texts and the six-digit codes. Not earlier: on the free plan the [e-mail texts are locked](https://supabase.com/docs/guides/auth/auth-email-templates) as long as Supabase sends the e-mails, and the deployment would fail.
- [ ] *Authentication → Rate Limits*: with your own mail provider Supabase starts at 30 e-mails an hour. Raise it before you tell a whole school.
- [ ] **You:** the Pro plan, before the first real student. The free plan has no backups, and it [pauses a project](https://supabase.com/docs/guides/platform/free-project-pausing) that is hardly used for a week. You get a warning by e-mail first, and *Resume project* wakes it up again.
- [ ] Accept the [data processing addendum](https://supabase.com/legal/customer-resources/data-processing-addendum), and do the same with every other provider here.

From a computer it also works without the connection to GitHub: `npx supabase login`, `npx supabase link --project-ref tjywckuriaigkwbbwqhg`, then `npx supabase db push` for new tables and, with the block switched on, `npx supabase config push` for the settings. `npx supabase config diff` shows beforehand what would change.

## 3. AI

- [ ] **You: Groq.** [API key](https://console.groq.com/keys), and switch on **Zero Data Retention** under [data controls](https://console.groq.com/settings/data-controls). The privacy policy says that Groq stores nothing, which is only true with this switch.
- [ ] **You: Google.** [API key](https://aistudio.google.com/apikey) from a project **with billing**. Without it, Google trains on what students say, and its terms forbid such an app in the EU. Set a budget alert in Google Cloud.
- [ ] The free plans last for about 200 to 350 messages a day, for all students together. For the launch set `PAID_FALLBACK_ENABLED=true`. `PAID_FALLBACK_DAILY_USD=1` caps it at one dollar a day, about 500 more messages.

## 4. E-mail

- [ ] **You:** an account at [Brevo](https://www.brevo.com/free-smtp-server) (France, data in the EU, 300 e-mails a day for free) or Resend (which stores everything [in the USA](https://resend.com/docs/dashboard/domains/regions.md), also with a European region). Add your domain there and enter the DNS records it shows, otherwise codes end up as spam.
- [ ] Use it twice: in Supabase for sign-in codes, and as `SMTP_URL` for order confirmations.

## 5. Protection against bots: Turnstile

- [ ] **You:** new widget in the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/turnstile) for your domain, mode *Managed*. It has a site key and a secret key, the app needs both.
- [ ] *Supabase → Authentication → Attack Protection*: enable captcha protection, choose Turnstile, enter the **secret** key. Do this together with the first deployment: from then on nobody can sign in without the check.

## 6. Payments: Stripe, first in test mode

- [ ] **You:** create the account. Stay in test mode until step 10.
- [ ] *Settings → Business → Public details*: name, support e-mail, links to `/agb` and `/datenschutz`.
- [ ] *Settings → Payment methods*: cards, Apple Pay, Google Pay and EPS cover most of Austria.
- [ ] *Settings → Billing → Customer portal*: allow invoices, save once. Nothing else is needed.
- [ ] *Developers → Webhooks*: endpoint `https://your-address/api/stripe/webhook` with these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`. Its signing secret is `STRIPE_WEBHOOK_SECRET`.
- [ ] Only if you charge VAT: set up Stripe Tax, then `STRIPE_AUTOMATIC_TAX=true`.

## 7. All settings in one file

- [ ] `cp .env.example .env.live` and fill it in. Git ignores it.

  | | |
  | --- | --- |
  | `NEXT_PUBLIC_APP_URL` | `https://your-address`, without a slash at the end |
  | `NEXT_PUBLIC_OPERATOR`, `…_ADDRESS`, `NEXT_PUBLIC_CONTACT_EMAIL` | your name, a postal address where you can be reached, e-mail |
  | `NEXT_PUBLIC_CONTACT_PHONE`, `NEXT_PUBLIC_OPERATOR_DETAILS`, `NEXT_PUBLIC_UID_NUMBER` | phone, chamber and trade authority, VAT number. What applies to you is in the [imprint guide](https://www.wko.at/internetrecht/website-impressum) of the WKO |
  | `ADMIN_EMAILS` | who may open `/admin` |
  | `NEXT_PUBLIC_SUPABASE_URL`, `…_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | *Project Settings → API Keys* |
  | `GROQ_API_KEY`, `GEMINI_API_KEY`, `PAID_FALLBACK_ENABLED` | step 3 |
  | `VOICE_TOOL_SECRET`, `CRON_SECRET` | two different values from `openssl rand -hex 32` |
  | `SMTP_URL`, `MAIL_FROM` | step 4 |
  | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | step 5 |
  | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | step 6 |
  | leave as they are | `NEXT_PUBLIC_MIN_AGE=18`, `CREDITS_STUB_PURCHASES=false`, `AI_PROVIDER`, `EMBEDDING_PROVIDER`, `VOICE_PROVIDER` |

- [ ] `npm run check:live -- --env=.env.live` tries every key and says what is wrong. It costs a few cents. In test mode it reports the Stripe key and nothing else.

## 8. The website: Vercel

- [ ] **You:** Pro plan, paid and not the trial. *Add New → Project*, import the repository. `vercel.json` already puts the servers in Frankfurt.
- [ ] *Environment Variables*: paste the whole content of `.env.live`. Deploy. `NEXT_PUBLIC_…` values are built in, so deploy again after changing one.
- [ ] **You:** *Settings → Domains*: add your domain and enter the DNS records Vercel shows at your domain provider. If the domain already has a website or e-mail, change only these records.
- [ ] Open `/impressum` and `/datenschutz`. "Noch nicht eingetragen" means that a setting is missing.

## 9. Background work, then the test

- [ ] Put your address and `CRON_SECRET` into `supabase/snippets/cron.sql` and run it in Supabase's SQL editor. The comment at the end shows how to see the answers, they have to be `200`.
- [ ] Go through this on a phone, at the real address:

| | Do | Right if |
| --- | --- | --- |
| a | Sign in with a new e-mail address | the six digits arrive within a minute, and not as spam |
| b | Ask something in German, then in English | the first word comes within 3 seconds, the answer is a hint and not the solution, `/admin` shows `groq` at $0 |
| c | *Quiz* with one wrong answer, then *Exam* | the score counts right and wrong, and in the exam there are no hints |
| d | Upload a PDF with text and a photo of handwritten maths, ask about both | the answer names document and page, and a tap opens the source |
| e | Finish the session | after about 20 seconds there are notes ("Du hast …") and flashcards |
| f | Buy 1 credit with card `4242 4242 4242 4242` | thanks on the page, +1 credit, confirmation by e-mail. Refund it in Stripe: the credit is gone again |
| g | Call. Interrupt the tutor, ask about your material, say "frag mich ab", switch the phone to flight mode for 30 seconds, call on, hang up | it stops when you talk, finds your material, changes the mode, continues with the right time left, and `/admin` shows what the call cost |

- [ ] Withdraw from the purchase in (f) at the bottom of any page: the acknowledgement arrives at once, and `/admin` shows what to refund.
- [ ] `npm run check` once more on the version that is online.

Groq has no setting for "at most 300 tokens of thinking". The app asks for the lowest effort and gives up on a provider after 8 seconds.

## 10. Real money

- [ ] **You:** finish Stripe's verification (identity, bank account), switch to live mode and repeat step 6 there. Products, webhooks and the portal don't move over from test mode.
- [ ] Put the live key and the live webhook secret into Vercel and `.env.live`, deploy, run `npm run check:live -- payments --env=.env.live`.
- [ ] Buy one credit with your own card and refund it.

## After the launch

- Look at `/admin` every day in the first week: costs, and withdrawals. The money has to go back within 14 days.
- Groq, Google and Stripe change models and terms. Models and prices are in `src/lib/ai/models.ts` and `src/lib/ai/free-router.ts`.
- When you change what happens to data, change `src/lib/legal` and the date in `text.ts` with it. Companies in the list follow the settings by themselves.
- Something is broken: *Vercel → Logs* has one line per event, without message texts. To stop all sales, delete `STRIPE_SECRET_KEY` and deploy. To stop calls, for example because they cost too much, set `VOICE_PROVIDER=off` and deploy: calls that are running go on, chat stays, and no credits are sold.
