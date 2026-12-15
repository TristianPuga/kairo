# Kairo

Set your field, places, job type and minimum pay once. See only the jobs that fit, track every application, and let a helper fill in application forms for you.

## How it works

    sources.json -> scripts/fetch-jobs.js -> site/jobs.json -> website filters it in your browser

Your settings and applications are saved only in your browser. Use "Download backup" to keep a copy.

## Run it on your computer

Needs Node 20+ and Python 3.

    npm test
    npm run test:apply       # needs: npm run setup:apply
    npm run test:extension   # loads the extension in Chromium
    npm run fetch
    npm start        # open http://localhost:8000

## Put it online (free)

1. Create a public GitHub repository and upload these files, including the `.github` folder.
2. In the repository: Settings > Pages > Source: **GitHub Actions**.
3. Actions tab > "Update jobs and publish site" > Run workflow.

The site then refreshes once a day. GitHub pauses scheduled workflows in repositories with no activity for 60 days.

## Match my resume

Click **Match my resume** and pick a PDF or .txt file. Kairo reads it inside your browser (it is never uploaded), finds your skills and coursework, and gives every job a fit score. "Best match" sorts by that score.

Only the list of skills it found is saved in your browser, not the resume. The scoring rules are in `site/resume.js`: add skills or job words there to improve matching.

## Chrome extension (easiest auto-fill)

No coding needed.

1. Download this repository (green **Code** button > Download ZIP) and unzip it.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked**, and pick the `extension` folder.
3. Click the Kairo icon, fill in **Your info**, add your resume, and press Save.
4. On any job application, click the icon, then **Fill this application**. Green outlines show what was filled, yellow shows what still needs you. Check everything, then submit yourself.
5. **Mark as applied in Kairo** opens your Kairo site and adds the job to Tracked.

Your info and resume stay in Chrome's storage on your computer. The extension can always read the page you click it on, and it can also fill forms embedded from Greenhouse, Lever, Ashby and Workday. Like the script below, it never answers work authorization, sponsorship, demographic or pay questions.

## Auto-fill applications (script)

A script on your computer opens each job you marked **Saved**, fills in your details and resume, then stops. You check the form and press Submit yourself.

It never answers demographic, work-authorization, sponsorship, pay, legal or essay questions. Required fields it left empty are outlined in yellow.

One-time setup:

    npm run setup:apply
    cp apply/profile.example.json apply/profile.json   # then edit it, and put your resume in apply/

Each time:

1. On the site, set jobs to **Saved**, then Tracked > **Backup**. Move the file into this folder.
2. `npm run apply -- my-applications.json`
3. For each job: check the form, press Submit, type `y` (or `s` to skip, `q` to stop).
4. On the site: Tracked > **Restore** the same file. Submitted jobs now show **Applied**.

Works best on Greenhouse, Lever and Ashby forms. Sites that need an account (Workday, iCIMS) open in the window for you to sign in; the browser remembers the login next time.

Your profile, resume and browser logins stay in `apply/` and are never uploaded (see `.gitignore`).

## Inbox tracking and drafted answers (free)

Both run on your computer. Nothing costs money and nothing is sent to an AI company.

**Setup once.** Create `apply/.env` (it is never uploaded):

    KAIRO_GMAIL=you@gmail.com
    KAIRO_GMAIL_APP_PASSWORD=abcd efgh ijkl mnop

Gmail app password: turn on 2-Step Verification, then Google Account > Security > App passwords. It can read your whole mailbox, so keep it private. Delete it any time.

**Inbox tracking.** `npm run inbox -- my-applications.json` reads your Gmail inbox (read-only: nothing is marked or deleted), keeps only emails that mention companies you applied to, and sorts each one as an interview, offer, rejection or confirmation using built-in phrase rules ("unfortunately…", "share your availability", "pleased to offer"). Jobs with no reply for 30 days become **Ghosted** (`--ghost-days 45` to change). Add `--dry-run` to preview. Then Restore the file on the site.

**Optional free AI.** Install [Ollama](https://ollama.com), then run `ollama pull llama3.2:3b` (about 2 GB). When it is running:
- `npm run inbox` uses it to sort emails more accurately (`--rules` forces the built-in rules).
- `npm run apply` uses it to draft open questions like "Why do you want to work here?" from your resume. Drafts are outlined in blue. Read and edit every one before you press Submit. It is told to use only facts from your resume and to skip legal, sponsorship, demographic and pay questions.

Without Ollama, those questions stay blank for you, and email sorting uses the rules. Pick another model with `KAIRO_MODEL=qwen3:4b` in `apply/.env`.

## Math and quant jobs

Pick **Math & quant** in the Field menu. It includes quant, trading, actuarial, statistics, operations research and cryptography roles from the internship lists, plus every opening at about 40 quant and trading firms (Jane Street, Hudson River Trading, DRW, IMC, Five Rings, Point72 and more; see `sources.json`).

**Federal math jobs (optional, free).** USAJOBS lists government mathematician, statistician, actuary and operations research jobs, with real closing dates. To include them:

1. Request a free key at https://developer.usajobs.gov/apirequest/ (it arrives by email, usually within a day).
2. In your repository: Settings > Secrets and variables > Actions > New repository secret. Add `USAJOBS_KEY` (the key) and `USAJOBS_EMAIL` (the email you used).
3. Run the "Update jobs and publish site" workflow.

## Apply-by dates

Jobs show **Apply by** when a deadline is known, in coral when it is a week away or less. Sort by **Closing soon** to see them first. Dates come from USAJOBS and from deadline sentences in Greenhouse, Lever and Ashby descriptions ("applications close January 15"). Most companies never post one, so expect dates on a small share of jobs. Jobs past their date are removed each day.

See which sources worked in the latest update: `/sources-report.json` on your site.

## Add companies

Edit `sources.json`. Use the company's name from its careers page address:

| Address looks like | Add to |
|---|---|
| job-boards.greenhouse.io/NAME | `greenhouse` |
| jobs.lever.co/NAME | `lever` |
| jobs.ashbyhq.com/NAME | `ashby` |

## Better matching from job descriptions

For jobs whose links go to Greenhouse, Lever or Ashby (about a quarter of the list), the daily update reads each company's public job board and saves the skills each description mentions, plus pay when it is posted. Only the skills list is stored, not the description. Resume matching uses it: a job only counts as your field if its description backs that up, and part of the score comes from how many of its skills you have.

## Limits

- The SimplifyJobs lists are mostly tech, hardware, product and quant roles, and include no pay.
- Pay and skills come from company boards when they publish them, so many jobs still say "Pay not listed" and match on title alone.
- Retail and local jobs mostly use other systems. Add those by hand under "My applications".
- There is no filter for your weekly schedule because postings rarely give reliable hours.

## Data credit

Listings include data from [SimplifyJobs](https://github.com/SimplifyJobs). This repository does not store a copy. We found no licence file in their internship repository, so check their terms before reusing the data.

## Contributing

Good first tasks: a new job source, sorting by pay, a "new since your last visit" marker. Run `npm test` before a pull request.

Code licence: MIT.
