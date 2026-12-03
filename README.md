# Cybersecurity Awareness Training (zero-cost, static)

Static HTML/CSS/JS app. No build step, no server. Questions live in a JSON database.

## Files
| File | Purpose |
|---|---|
| `index.html` | Page shell |
| `questions.json` | **Question database**: topics + videos, organisation variables, draw plan, 41 scenarios |
| `app.js` | Flow, random draw, scene rendering (Outlook-style email), navigation, YouTube gating, logging. **Edit `CONFIG` here** |
| `styles.css` | Layout and the Outlook / phone / Wi-Fi / browser mock-ups |
| `guide.pdf` | Downloadable best-practice and "things not to do" guide, offered on the result and video pages |
| `validate.js` | Checks `questions.json` for mistakes: `node validate.js` |
| `questions.js` | Empty stub from v2 (safe to delete) |

## How the question draw works
Each attempt draws random questions per topic according to `plan` in `questions.json` (initial = 12, refresher = 8), always including at least one genuine (legitimate) message. Questions the learner has already seen in this browser are used last, so the retake and the refresher get different scenarios. Answer order is shuffled. Learners can go back and forward between scenarios; answered scenarios stay locked.

## Courses
- Initial course: `https://<user>.github.io/<repo>/`
- 6-month refresher: `https://<user>.github.io/<repo>/?mode=refresher`
- Gophish landing redirect: `https://<user>.github.io/<repo>/?src=gophish&tag=phishing_scams&rid={{.RId}}`

## Add or edit questions
Add an object to `questions` in `questions.json` (copy an existing one). Fields: `id`, `topic`, `difficulty` (1-3), `legit` (true for a genuine message), `scene` (kind: email, sms, chat, call, wifi, browser, mfa, situation), `question`, 4 `options`, `answer` (0-3), 2-sentence `feedback`. For a genuine message use the option `"@LEGIT"` as the correct answer (and as a distractor in phishing questions so it doesn't give answers away). Then run `node validate.js` and bump `version` (resets learners' saved progress).

## Customise
- Organisation name, domain, executives, IT phone: `vars` in `questions.json` (defaults are fictional).
- Pass mark, video rules, logging endpoint: `CONFIG` in `app.js`.
- Guide content: regenerate `guide.pdf` or replace the file with your own PDF of the same name.

## Test locally
The page loads `questions.json` with `fetch`, and the YouTube player does not work from `file://`. Run `python -m http.server 8000` in this folder and open `http://localhost:8000`.

## Known limits
- Gating and scoring run in the browser: suitable for awareness, not tamper-proof audit evidence.
- Names/emails are self-declared; there is no login.
- The "seen questions" memory is per browser; a different browser or private window gets a fresh draw.
- Check every YouTube video allows embedding before launch.
