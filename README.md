# Lernbuddy

Bilingual (German/English) AI tutor for students: free chat, paid voice calls, study notes, flashcards and a light study plan.

Work in progress. Setup so far:

```bash
npm install
npm run db:start            # local Supabase, needs Docker
cp .env.example .env.local  # paste the publishable and secret key it printed
npm run dev                 # http://localhost:3000
```

Sign-in e-mails land in the local inbox at http://127.0.0.1:54324.
