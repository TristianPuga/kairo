// Opens each "saved" job, fills what it safely can, then waits while YOU check and press Submit.
// Usage: npm run apply -- my-applications.json
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { chromium } = require("playwright");
const { planFill, markMissing, markDrafted } = require("./fill");
const { draftAnswers } = require("./draft");
const { resumeText } = require("./resume-text");
const { aiReady } = require("./ai");

// Many links go to the job description. These sites keep the form at a fixed address.
function formUrl(url) {
  const u = new URL(url);
  if (u.hostname === "jobs.lever.co" && !u.pathname.endsWith("/apply")) u.pathname = u.pathname.replace(/\/$/, "") + "/apply";
  if (u.hostname === "jobs.ashbyhq.com" && !u.pathname.endsWith("/application")) u.pathname = u.pathname.replace(/\/$/, "") + "/application";
  return u.toString();
}

// Fill every frame of the page (some companies embed the form in a frame).
// opts.draft: async ({ questions }) => answers[] — the local AI drafts open questions when given.
async function fillPage(page, profile, answers, opts = {}) {
  const filled = [], asks = [];
  for (const frame of page.frames()) {
    let plan;
    try { plan = await frame.evaluate(planFill, { profile, answers }); } catch { continue; }
    for (const step of plan) {
      if (step.kind === "ask") { asks.push([frame, step]); continue; }
      const field = frame.locator(`[data-ff="${step.key}"]`);
      try {
        if (step.kind === "file") { if (profile.resume) await field.setInputFiles(profile.resume); else continue; }
        else if (step.kind === "select") await field.selectOption(step.value);
        else await field.fill(step.value);
        filled.push(step.label.slice(0, 40));
      } catch { /* field changed under us; leave it for you */ }
    }
  }
  let drafted = 0;
  if (opts.draft && asks.length) {
    try {
      const texts = await opts.draft({ questions: asks.map(([, s]) => s.question) });
      for (const [i, [frame, step]] of asks.entries()) {
        if (!texts[i]) continue;
        await frame.locator(`[data-ff="${step.key}"]`).fill(texts[i]).catch(() => {});
        await frame.evaluate(markDrafted, [step.key]).catch(() => {});
        drafted++;
      }
    } catch (e) { console.log("AI could not draft answers:", e.message); }
  }
  let missing = 0;
  for (const frame of page.frames()) missing += await frame.evaluate(markMissing).catch(() => 0);
  return { filled, missing, drafted, questions: asks.length };
}

// If the page shows no form yet, click its "Apply" button once.
async function openForm(page) {
  const fields = await page.locator("input[type=email]:visible, input[name*=name i]:visible").count();
  if (fields) return;
  const btn = page.getByRole("link", { name: /^apply/i }).or(page.getByRole("button", { name: /^apply/i })).first();
  if (await btn.count()) { await btn.click().catch(() => {}); await page.waitForTimeout(3000); }
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Give the backup file from the site: npm run apply -- my-applications.json");
  const profilePath = path.join(__dirname, "profile.json");
  if (!fs.existsSync(profilePath)) throw new Error("Copy apply/profile.example.json to apply/profile.json and fill it in.");
  const { answers = {}, ...profile } = JSON.parse(fs.readFileSync(profilePath, "utf8"));
  if (profile.resume) profile.resume = path.resolve(path.dirname(profilePath), profile.resume);
  if (profile.resume && !fs.existsSync(profile.resume)) throw new Error("Resume not found: " + profile.resume);

  const resume = !process.env.KAIRO_NO_DRAFT && await aiReady() ? await resumeText(profile.resume) : null;
  if (resume === null) console.log("Open questions will stay blank for you to answer.");
  const tracked = JSON.parse(fs.readFileSync(file, "utf8"));
  const queue = Object.entries(tracked).filter(([, e]) => e.status === "saved" && /^https?:/.test(e.job.url || ""));
  if (!queue.length) return console.log('Nothing to do. On the site, set jobs to "Saved", then Backup.');

  // Keeps your logins between runs, in apply/.browser (never uploaded).
  const browser = await chromium.launchPersistentContext(path.join(__dirname, ".browser"), {
    headless: !!process.env.KAIRO_HEADLESS, viewport: null,
    executablePath: process.env.KAIRO_CHROME || undefined,
  });
  const rl = readline.createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async q => { process.stdout.write(q); const r = await lines.next(); return r.done ? "q" : r.value; };
  const page = browser.pages()[0] || await browser.newPage();

  for (const [i, [id, entry]] of queue.entries()) {
    const { job } = entry;
    console.log(`\n[${i + 1}/${queue.length}] ${job.title} — ${job.company}`);
    try {
      await page.goto(formUrl(job.url), { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(2500);
      await openForm(page);
      const draft = resume === null ? null : ({ questions }) => draftAnswers({ resume, job, questions });
      const { filled, missing, drafted } = await fillPage(page, profile, answers, { draft });
      console.log(`Filled ${filled.length} field(s).` + (drafted ? ` AI drafted ${drafted} answer(s) (blue) — read and edit them.` : "") + ` ${missing} required field(s) still empty (yellow).`);
    } catch (e) { console.log("Could not load the form:", e.message); }

    const a = (await ask("Check it, press Submit in the browser, then type  y = submitted, s = skip, q = quit: ")).trim().toLowerCase();
    if (a === "q") break;
    if (a === "y") {
      tracked[id] = { ...entry, status: "applied", date: new Date().toLocaleDateString(), appliedAt: new Date().toISOString(), reached: Math.max(1, entry.reached || 0) };
      fs.writeFileSync(file, JSON.stringify(tracked, null, 2));   // saved after each job
    }
  }
  rl.close();
  await browser.close();
  console.log(`\nDone. On the site: Tracked > Restore > ${path.basename(file)}`);
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { formUrl, fillPage };
