# Cybersecurity Awareness Training (zero-cost, static)

Static HTML/CSS/JS app. No build step, no server.

## Files
| File | Purpose |
|---|---|
| `index.html` | Page shell |
| `questions.js` | Topic groups + all scenarios (sets A, B, R) |
| `app.js` | Flow, scene rendering, YouTube gating, logging. **Edit `CONFIG` here** |
| `styles.css` | Layout and the email / phone / Wi-Fi / browser mock-ups |

## Courses
- Initial course: `https://<user>.github.io/<repo>/`
- 6-month refresher: `https://<user>.github.io/<repo>/?mode=refresher`
- Gophish landing redirect: `https://<user>.github.io/<repo>/?src=gophish&tag=phishing_scams&rid={{.RId}}`

## Deploy on GitHub Pages
1. Create a new repository and upload these files to the root.
2. Settings → Pages → Source: *Deploy from a branch* → `main` / `/ (root)` → Save.
3. After ~1 minute the site is live at `https://<user>.github.io/<repo>/`.

## Test locally
The YouTube player does not work from `file://`. Run `python -m http.server 8000` in this folder and open `http://localhost:8000`.

## Customise
- Organisation name, domain, executives, IT phone: `CONFIG.VARS` in `app.js` (defaults are fictional).
- Add or edit scenarios in `questions.js`; keep 12 items in set A, 12 in B, 8 in R.
- Bump `COURSE_VERSION` after changing questions (resets learners' saved progress).

## Known limits
- Gating and scoring run in the browser: suitable for awareness, not tamper-proof audit evidence.
- Names/emails are self-declared; there is no login.
- Check every YouTube video allows embedding before launch.
