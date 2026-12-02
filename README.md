# Job Autofill

A Chrome extension that fills job applications on any site (Workday, Greenhouse, Lever, Ashby, Workable,
company career pages) from **facts you've saved**, then stops so you can review and submit.

- It **never submits** an application.
- It **never writes** anything for you: essays, cover letters, salary and "how did you hear about us" are always yours.
- It **never guesses**: if a question doesn't clearly match a saved fact, it leaves it blank and lists it in the side panel.

> Some employers and job sites don't allow automated tools. This extension keeps a person in charge of every
> application, but you're responsible for following the rules of the sites you use it on.

## Install

You need [Node.js](https://nodejs.org) 20 or newer and Chrome.

```sh
git clone https://github.com/hhn2/job-autofill.git
cd job-autofill
npm install
npm run build
```

Then in Chrome: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the `dist/` folder.
Pin the extension so its icon stays in the toolbar.

After pulling changes, run `npm run build` again and press the reload icon on the extension's card.

## Set up your facts

Click the extension icon, then **My facts**.

1. Fill in what you'd like it to enter. Anything left blank is asked each time. To start faster, copy
   `examples/facts.example.json`, replace the values with yours, and use **Import starter file…**. Imported
   values only fill the page; nothing is stored until you check them and press **Save**.
2. Choose your resume (PDF). The same file is uploaded everywhere.
3. Press **Export backup** now and then. Removing the extension deletes your facts.

Your facts stay in Chrome on your computer and aren't sent anywhere. They're **not encrypted**, so don't add
passwords, government ID numbers or your date of birth.

## Use it

Open an application, click the extension icon to open the side panel, and press **Fill**. The first time on a site,
Chrome asks you to allow it (including any form embedded from another site). After that it still only runs when you
press Fill. You can remove sites in the extension's details under **Site access**.

On each page it:

1. Uploads your resume first and waits for the site to read it.
2. Corrects anything the site's resume reader got wrong, using your saved facts.
3. Fills the remaining questions it's sure about.
4. Checks again for follow-up questions that appeared after an answer.
5. Presses **Next** / **Save and Continue** only if nothing on the page could submit and every required question is answered.

Then answer what's under **Needs you** in the panel (or on the page), review everything, and submit yourself.

| In the panel | Meaning |
| --- | --- |
| filled / corrected | Entered from a saved fact |
| check | The site's resume reader filled it and no saved fact covers it |
| kept | It already had a value when you pressed Fill; left alone |
| yours | Consent, certification or signature: never touched |
| Needs you | No saved fact, an unclear question, writing that's yours to do, or a value the page didn't accept |

**Save for next time** appears for factual questions, so new questions are only asked once. It never appears for
essays, or for follow-ups like "If yes, please explain" whose answer depends on another question.

## What it handles, and what it doesn't

- **Tested live** (with a fake profile, never submitted): Greenhouse, Lever, Ashby, Workable.
- **Workday is experimental.** It was built and tested against a hand-written imitation, because real Workday
  applications need an account. Read each page before letting it continue. Work history, dates and "Add another"
  sections are left to you. Sign in yourself.
- **CAPTCHAs and bot checks** are yours to solve; it ignores those frames.
- **Work authorization and sponsorship** are saved for **Canada and the US only**. Questions about other countries
  are asked every time.
- Labels are matched by rules in `src/catalog.ts`. A wording the rules don't know is asked rather than guessed.
  Contributions that add wordings (with a test) are welcome.

## How it works

| Part | File |
| --- | --- |
| The facts it knows and the question wordings that mean each one | `src/catalog.ts` |
| Deciding fill / ask / leave for one question | `src/match.ts` |
| Which buttons are safe to press | `src/buttons.ts` |
| Finding questions on a page and their labels | `src/page/scan.ts` |
| Typing, choosing, uploading, and checking values stuck | `src/page/widgets.ts` |
| Running a whole page, resume parsing, Next | `src/page/fill.ts` |
| Side panel, My facts page, permissions | `src/extension/` |

## Develop

```sh
npm test               # question matching and button safety
npm run test:pages     # fills test forms in a real browser
npm run typecheck
```

`npm run test:pages` needs Playwright's browser once: `npx playwright install chromium`.

The page tests use hand-written forms in `tests/fixtures/` that copy each site's structure, plus pages that
imitate live behaviour (dropdowns, search boxes, resume parsing, multi-page flows). They're imitations, so changes
should also be tried on real forms:

- `node scripts/live-trial.mjs <url>` fills a real form with a **fake** profile in a throwaway browser. It never
  uploads a resume and never submits. Set `START="I'm interested"` to press a button that opens the form first.
- `node scripts/panel-check.mjs <url>` does the same through the real side panel and saves screenshots to `test-results/panel/`.
- `node scripts/capture-fixture.mjs <url> <name>` saves a copy of a form to `tests/fixtures/captured/` for local study.
  Those are other companies' pages, so that folder is git-ignored. Don't commit them.

`npm run build` also makes `dist-trial/`, a copy that's pre-allowed on every site for the scripts above.
Never load `dist-trial/` into your own Chrome.

## License

[MIT](LICENSE)
