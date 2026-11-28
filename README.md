# MAS Plan Portal

Plan upload and dashboard for the **MAS Automate Pick System**. It is a separate website (its own GitHub repo and Vercel project) that talks to the **same Cloudflare Worker API** as the main system. It uses the same users, rights and data.

## What it does

| Page | What |
|---|---|
| **Dashboard** (`/`) | Day plan dashboard. Choose the day and the Pick. It shows the **Plant summary** in **Simple** cards and **All columns**, the same as the main system. |
| **Plan upload** (`/plan/`) | 1. Choose the day and the plant.<br>2. Choose **New Pick** (the next Pick No, with a Pick ID and an optional JOB ID) or an existing Pick, whose plan is replaced.<br>3. Choose the Plan format file and look at the preview: lines, QTY, Remarks, the Pick column, warnings.<br>4. For an existing Pick, **Check** shows the change without saving anything.<br>5. **Upload** saves the plan.<br>A **Pick** column (1, 2, …) puts each line into that Pick of the same day and plant. |
| **Remark report** (`/report/`) | Choose a date range and a plan **Remark**. For each line it shows Plan QTY, picked by Pick all matched (auto) and manual, rolls and balance, plus the pallets picked outside the system. The report downloads as Excel. |

The reports (ZMMBE, ZINSR, ZCOMENT VIEW, Korber, ZROLLMGT), picking and the other pages are in the main system. Links to those pages open the main system.

## Setup

1. Create a new GitHub repo (for example `mas-plan-portal`) and upload these files. Upload the files themselves, not the zip.
2. In Vercel, go to **Add New → Project**, import the repo, and keep Framework = Next.js.
3. Add these **Environment Variables**:
   - `NEXT_PUBLIC_API_URL`: the Worker URL of the main system. It is the same value as in the main system's Vercel settings, with no trailing `/`.
   - `NEXT_PUBLIC_MAIN_URL`: the main system's website address, with no trailing `/`.
4. Deploy.
5. Check the Worker's **ALLOWED_ORIGINS**:
   - If it is `*`, nothing more is needed.
   - If it lists sites, add this portal's address, for example `https://mas-plan-portal.vercel.app`, in Cloudflare → Worker → Settings → Variables.
6. Sign in with a MAS Automate Pick System user. Viewers can only see the Dashboard and the report.

The Worker must be **API 142 or newer**, the release that added the Remark report.

## Notes

- Company data: this site shows internal SO / stock data. Get IT / management approval before you publish it, and keep the Vercel project private to your team.
- No password or API key is stored in this repo. Sign-in goes to the Worker, the same as in the main system.
- The code is a copy of the main system's website, trimmed to these pages. When the main system changes its Plan format rules or the Plant summary, copy `lib/` and `components/` again.
