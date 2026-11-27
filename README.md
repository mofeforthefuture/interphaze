# Interphaze · Dear Santa

A spin-the-wheel draw for 19 mystery boxes. Guests scan a QR code, enter their name, pick their church and spin. The Supabase backend decides each result, and it makes sure **at least one person from every church wins**.

Every prize is the same mystery box. Winners are told apart by a **claim code**, handed out in the order people win so the codes spell INTERPHAZE COMMUNITY:

```
I001 N001 T001 E001 R001 P001 H001 A001 Z001 E002
C001 O001 M001 M002 U001 N002 I002 T002 Y001
```

Built with React + Vite.

```
src/pages/SpinPage.jsx    ← the page guests see at /  (QR → name + church → spin)
src/pages/AdminPage.jsx   ← your dashboard at /admin: claim codes, settings, printable QR, reset
src/components/Wheel.jsx  ← the animated wheel
src/lib/wheel.js          ← the wheel's slices (labels and colours)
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

## Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Go to **SQL Editor → New query**, paste all of `supabase/schema.sql` and click **Run**. Run it again whenever this file changes; it upgrades the database in place.
3. Set your own admin PIN and event code, in a new SQL query:
   ```sql
   update settings set admin_pin = 'your-secret-pin', event_code = 'ENVOYS2026' where id = 1;
   ```
4. Go to **Project Settings → API Keys**, copy the **Project URL** and the **publishable** key into `.env.local`:
   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_...
   ```
   Restart `npm run dev` after changing it.

## Put it online

- **Vercel or Netlify (recommended):** import the project from GitHub, and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables in the host's settings. Build command `npm run build`, output folder `dist`.
- **Netlify Drop:** run `npm run build`, then drag the `dist` folder onto [app.netlify.com/drop](https://app.netlify.com/drop). The keys from `.env.local` are baked in at build time.

`public/_redirects` (Netlify) and `vercel.json` make `/admin` work on refresh.

Then open `https://your-site/admin`, enter your PIN, and click **Print QR poster**. The QR opens the wheel with the event code built in.

**Before the event:** do a test run with a few phones, then use **Reset** on the admin page to clear the test players and free every claim code.

## How winning works

- Each person gets **3 spins** by default. Landing on **Spin Again** uses a spin and lets them go again. Once they win, they're done.
- Each spin has a **30% win chance** by default. You can change both numbers on the admin page.
- A win lands on a **Mystery Box** or **Dear Santa** slice. Either way the prize is a mystery box, and the popup reads *"Congratulations [Name], you have just won a mystery box"* with the claim code.
- **Every church wins at least once.** While the "Guarantee a winner from every church" setting is on:
  - Once there are only as many boxes left as there are churches still waiting for a winner, those boxes are held for those churches. Churches that already have a winner land on Spin Again.
  - For a church with no winner yet, a person's **last spin always wins**.
- The result is picked on the server. The wheel only animates to it, so nobody can cheat from their phone.
- Each phone can register one person. Reloading the page brings back the same player with the spins they have left.

**At the end of the night:** if a church had nobody there, its held box stays locked. To let everyone else win it, turn **off** "Guarantee a winner from every church" on the admin page.

The 20th pack, **Papa's Own**, is handed out separately and isn't on the wheel.

## Prize desk

Winners see their **claim code** on their phone. Find it in the Claim codes table on the admin page and tick **Collected** when you hand over the box.

## Changing things

- **Churches / branches:** the 13 Envoys branches live in the `churches` table in Table Editor. Add, rename or remove rows; the dropdown and the guarantee follow automatically.
- **Claim codes:** the `claim_codes` table. `seq` sets the order they're given out.
- **Wheel labels:** `SLICES` in `src/lib/wheel.js`. Keep it to 5 different labels.
