# Envoys Spin & Win

A spin-the-wheel prize draw with 19 gifts. Guests scan a QR code, enter their name, pick their church and spin. The Supabase backend decides each result, and it makes sure **at least one person from every church wins**.

Built with React + Vite.

```
src/pages/SpinPage.jsx    ← the page guests see at /  (QR → name + church → spin)
src/pages/AdminPage.jsx   ← your dashboard at /admin: winners, stock, settings, printable QR, reset
src/components/Wheel.jsx  ← the animated wheel
src/lib/api.js            ← talks to Supabase (or the built-in demo backend)
supabase/schema.sql       ← database tables + the spin logic
.env.local                ← put your Supabase URL + anon key here
```

## Run it on your computer

```bash
npm install
npm run dev
```

Then open http://localhost:5173/?code=ENVOYS2026. With `.env.local` empty it runs in **demo mode**, which saves data only in that browser. The admin page is at http://localhost:5173/admin and the demo PIN is `change-me`.

## Set up Supabase (about 10 minutes)

1. Create a project at [supabase.com](https://supabase.com).
2. Go to **SQL Editor → New query**, paste all of `supabase/schema.sql` and click **Run**.
3. Set your own admin PIN and event code, in a new SQL query:
   ```sql
   update settings set admin_pin = 'your-secret-pin', event_code = 'ENVOYS2026' where id = 1;
   ```
4. Put in your real gifts: go to **Table Editor → gifts** and edit `name` (keep names short so they fit on the wheel). If you have more than one of a gift, raise its `quantity`.
5. Go to **Project Settings → API**, copy the **Project URL** and the **anon public** key into `.env.local`:
   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
   Restart `npm run dev` after changing it.

## Put it online

- **Vercel or Netlify (recommended):** import the project from GitHub, and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables in the host's settings. Build command `npm run build`, output folder `dist`.
- **Netlify Drop:** run `npm run build`, then drag the `dist` folder onto [app.netlify.com/drop](https://app.netlify.com/drop). The keys from `.env.local` are baked in at build time.

`public/_redirects` (Netlify) and `vercel.json` make `/admin` work on refresh.

Then open `https://your-site/admin`, enter your PIN, and click **Print QR poster**. The QR opens the wheel with the event code built in.

**Before the event:** do a test run with a few phones, then use **Reset** on the admin page to clear the test players and put every prize back.

## How winning works

- Each person gets **3 spins** by default. Landing on **Spin Again** uses a spin and lets them go again. Once they win, they're done.
- Each spin has a **30% win chance** by default. You can change both numbers on the admin page.
- **Every church wins at least once.** While the "Guarantee a winner from every church" setting is on:
  - Once there are only as many prizes left as there are churches still waiting for a winner, those prizes are held for those churches. Churches that already have a winner land on Spin Again.
  - For a church with no winner yet, a person's **last spin always wins**.
- The result is picked on the server. The wheel only animates to it, so nobody can cheat from their phone.
- Each phone can register one person. Reloading the page brings back the same player with the spins they have left.

**At the end of the night:** if a church had nobody there, its held prize stays locked. To let everyone else win it, turn **off** "Guarantee a winner from every church" on the admin page.

## Prize desk

Winners see a **claim code** on their phone. Find it in the Winners table on the admin page and tick **Collected** when you hand over the prize.

## Changing churches

The church list is the `churches` table, so you can add, rename or remove churches in Table Editor. The dropdown and the guarantee both update automatically.
# interphaze
# interphaze
# interphaze
