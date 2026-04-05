# DSA Tracker

Your personal daily DSA problem tracker with offline support, file attachments, Notion links, and Excel export.

## Files
- `index.html` — main app
- `style.css` — styles
- `app.js` — logic + localStorage + Excel export
- `sw.js` — Service Worker (offline support)
- `netlify.toml` — Netlify deployment config

## Run locally
Just open `index.html` in any browser. No server needed.

## Deploy to Netlify (free)
1. Go to https://netlify.com and sign up free
2. Click **"Add new site"** → **"Deploy manually"**
3. Drag and drop the entire `dsa-tracker` folder
4. Your site goes live instantly at a URL like `dsa-tracker-xyz.netlify.app`
5. After first load, the site works 100% **offline** via Service Worker

## Your data is always safe
- All questions saved in **browser localStorage** — survives page closes, refreshes, going offline
- Use **Backup** button to download a `.json` file of all your data
- Use **Restore** button to reload from any backup
- If you ever switch browsers or devices, just restore from your backup JSON

## Features
- Add questions with date, difficulty, platform, code link
- Paste solution code directly
- Add a Notion page link (shows as a card)
- Attach any file to solution (code files, PDFs, etc.)
- Attach images or files to hints (shown with zoom)
- Toggle done/pending, cycle difficulty
- Filter by difficulty / status / platform
- Export to Excel with Summary sheet
- 🔥 Streak tracker
- Dark / light mode
- Works fully offline after first visit
