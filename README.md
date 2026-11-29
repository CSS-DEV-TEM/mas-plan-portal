# MAS Plan Portal

Plan upload and dashboard for the **MAS Automate Pick System**. It is a separate website (its own GitHub repo and Vercel project) that talks to the **same Cloudflare Worker API** as the main system. It uses the same users, rights and data.

## What it does

| Page | What |
|---|---|
| **Home** (`/`) | Two big buttons (Upload a plan, Remark report) and the **Picks of the day**: an **All plants** card for the whole day and one card per Pick (Pick ID, lines, Plan QTY, picked, balance, a ring gauge). Use ◀ ▶ to change the day. **Click a card** to open its Plant summary. At the top of the day: the **key figures** — the same 16 cards as the main system's Day plan (Plan lines … Stock coverage); Posibal pending opens the plan report. A Pick whose plan was deleted in the main system is not shown, and Home updates by itself (live) when a plan is uploaded or deleted. |
| **Upload a plan** (`/plan/`) | 1. Choose the Plan file (the plant is filled from the file when it has one plant).<br>2. Check the day and the plant, and enter the **Received time** (when the plan was received; **Now** fills the current time). It must be filled.<br>3. Press **Upload plan**: a new Pick is made, and the result shows its Pick ID, the Received time and the Upload time.<br>The Received time is saved as the Pick's received time (the same one the main system's Plant summary uses); the Upload time is saved with the plan lines.<br>**More options** (closed by default): JOB ID, replace the plan of an existing Pick, Check first, and the first rows of the file. A **Pick** column (1, 2, …) still puts each line into that Pick. |
| **Remark report** (`/report/`) | Choose the dates and a Remark, then **Download Excel**. The details by remark / plant are under a closed section. |
| **Plant summary** (`/summary/`) | Opened from a Home card: the Plant summary in **All columns** of that Pick (`?rid=`) or of all plants of the day (`?day=`), with each Pick's Received and Upload times and the 16 key figure cards on top. |

The reports (ZMMBE, ZINSR, ZCOMENT VIEW, Korber, ZROLLMGT), picking and the other pages are only in the main system. The portal has **no link to the main system**: a main-system page address opened on the portal goes to the portal's Home. (A `NEXT_PUBLIC_MAIN_URL` variable left in Vercel is not used any more and can be deleted.)

## Look

The portal uses its own **Glassy** theme (dark frosted glass over a warm background, colour gradient Pick cards with a ring gauge). It is set by `class="gd"` on `<html>` in `app/layout.tsx` and the last part of `app/globals.css`; remove that class to get the main system's look back.

## Setup

1. Create a new GitHub repo (for example `mas-plan-portal`) and upload these files. Upload the files themselves, not the zip.
2. In Vercel, go to **Add New → Project**, import the repo, and keep Framework = Next.js.
3. Add these **Environment Variables**:
   - `NEXT_PUBLIC_API_URL`: the Worker URL of the main system. It is the same value as in the main system's Vercel settings, with no trailing `/`.
4. Deploy.
5. Check the Worker's **ALLOWED_ORIGINS**:
   - If it is `*`, nothing more is needed.
   - If it lists sites, add this portal's address, for example `https://mas-plan-portal.vercel.app`, in Cloudflare → Worker → Settings → Variables.
6. Give **Portal access** in the main system: **Settings → Users & roles → Portal** (tick it per user). Only those users (and every Admin) can sign in here. Users and roles are made and changed **only in the main system**; when the tick is taken away, an open Portal session stops within a minute. On the Portal every signed-in user sees **all plans** (Dashboard, Plant summary, Remark report — read only); in the main system a User (own plan) still sees only their own. Viewers cannot upload.

The Worker must be **API 147 or newer** (Portal access, all plans on the Portal).

## Notes

- Company data: this site shows internal SO / stock data. Get IT / management approval before you publish it, and keep the Vercel project private to your team.
- No password or API key is stored in this repo. Sign-in goes to the Worker, the same as in the main system.
- The code is a copy of the main system's website, trimmed to these pages. When the main system changes its Plan format rules or the Plant summary, copy `lib/` and `components/` again.
