// Reads your Gmail (read-only) and updates your tracker: interview, offer, rejected, or ghosted.
// Free: sorts emails with built-in rules, or with a local AI (Ollama) if you have it running.
// Usage: npm run inbox -- my-applications.json [--ghost-days 30] [--dry-run] [--rules]
const fs = require("fs");
const path = require("path");
const { askJson, aiReady } = require("./ai");

const RANK = { saved: 0, applied: 1, ghosted: 1, rejected: 1, interview: 2, offer: 3 };
const GENERIC = new Set(["the", "and", "inc", "llc", "ltd", "corp", "corporation", "company", "group", "global", "international", "systems", "technologies", "technology", "labs", "solutions", "services", "holdings", "partners", "america", "usa"]);

// Words that identify a company in an email: its full name and its first distinctive word.
function companyWords(name) {
  const clean = String(name || "").toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9& ]/g, " ").replace(/\s+/g, " ").trim();
  const words = clean.split(" ").filter(w => w.length >= 3 && !GENERIC.has(w));
  return [...new Set([clean, words[0]].filter(w => w && w.length >= 3))];
}

// Jobs worth checking: anything you applied to and haven't closed out.
function openJobs(tracked) {
  return Object.entries(tracked).filter(([, e]) => ["applied", "interview", "ghosted"].includes(e.status));
}

const mentions = (hay, w) => new RegExp("(^|[^a-z0-9])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![a-z0-9])").test(hay);
const hayOf = m => `${m.from} ${m.subject} ${(m.text || "").slice(0, 2000)}`.toLowerCase();

// Keep only emails that mention one of your companies (in sender, subject, or the start of the text).
function candidateEmails(emails, tracked) {
  const jobs = openJobs(tracked).map(([id, e]) => ({ id, words: companyWords(e.job.company) }));
  return emails.filter(m => { const hay = hayOf(m); return jobs.some(j => j.words.some(w => mentions(hay, w))); });
}

// Which job is this email about? Company first, then title words, then the most recent application.
function matchJob(m, tracked) {
  const hay = hayOf(m);
  const hits = openJobs(tracked).filter(([, e]) => companyWords(e.job.company).some(w => mentions(hay, w)));
  if (hits.length < 2) return hits[0]?.[0] || "";
  const titleWords = t => String(t).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3 && !["intern", "internship", "summer"].includes(w));
  return hits.map(([id, e]) => [id, titleWords(e.job.title).filter(w => mentions(hay, w)).length, Date.parse(e.appliedAt || e.date) || 0])
    .sort((a, b) => b[1] - a[1] || b[2] - a[2])[0][0];
}

// Free sorting with phrases recruiters use. Order matters: a rejection often also says "thanks for applying".
const PHRASES = [
  ["offer", /\b(pleased|happy|excited|delighted|thrilled) to (extend|offer)|\boffer letter\b|\bextend(ing)? (you )?an offer\b|\bjob offer\b|\bwe('d| would) like to offer\b/],
  ["rejected", /\bunfortunately\b|\bnot (be )?moving forward\b|\bmove forward with other|\bproceed(ing)? with other|\bother candidates\b|\bnot (been )?selected\b|\bno longer (being )?considered\b|\bposition has been filled\b|\bregret to inform\b|\bdecided not to\b|\bwill not be (moving|proceeding)\b|\bpursue other\b/],
  ["interview", /\b(invite|invited|inviting) you to\b|\bwould (like|love) to (schedule|set up|invite|speak|chat|talk)\b|\byour availability\b|\b(schedule|book) (a|an|your) (time|call|interview|chat)\b|calendly\.com|\bphone screen\b|\bcoding (challenge|assessment)\b|\bonline assessment\b|\btechnical (assessment|screen)\b|hackerrank|codesignal|hirevue|\btake[- ]home\b|\bnext round\b/],
  ["applied", /\b(received|receipt of) your application\b|\bthanks? (you )?for (applying|your application|submitting)\b|\bapplication (has been |was )?(received|submitted)\b|\bwe('ve| have) received\b/],
  ["interview", /\binterview\b/],
];
function ruleOutcome(m) {
  const t = `${m.subject} ${m.text || ""}`.toLowerCase();
  for (const [outcome, re] of PHRASES) { const hit = t.match(re); if (hit) return [outcome, `said "${hit[0].trim()}"`]; }
  return ["other", "no clear signal"];
}
function ruleClassify(emails, tracked) {
  return emails.map((m, i) => {
    const [outcome, reason] = ruleOutcome(m);
    return { email: i, job_id: matchJob(m, tracked), outcome, reason, emailId: m.id, subject: m.subject, date: m.date };
  });
}

const SCHEMA = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          email: { type: "integer" },
          job_id: { type: "string" },
          outcome: { type: "string", enum: ["applied", "interview", "offer", "rejected", "other"] },
          reason: { type: "string" },
        },
        required: ["email", "job_id", "outcome", "reason"], additionalProperties: false,
      },
    },
  },
  required: ["results"], additionalProperties: false,
};

const SYSTEM = `You sort a job seeker's emails. For each email, decide which listed job it is about and what it means:
- "applied": confirms an application was received
- "interview": invites to an interview, phone screen, assessment, coding test, or next round
- "offer": a job or internship offer
- "rejected": they are not moving forward
- "other": newsletters, job alerts, marketing, or anything unclear
Use job_id "" if no listed job fits. Be conservative: if unsure, use "other". reason: under 12 words.`;

// Ask the local AI about emails in small batches. `ask` is swappable for tests.
async function classify(emails, tracked, ask = askJson) {
  const jobs = openJobs(tracked).map(([id, e]) => `${id} | ${e.job.company} | ${e.job.title}`).join("\n");
  const out = [];
  for (let i = 0; i < emails.length; i += 5) {
    const batch = emails.slice(i, i + 5);
    const prompt = `Jobs (id | company | title):\n${jobs}\n\nEmails:\n` + batch.map((m, n) =>
      `--- email ${n}\nFrom: ${m.from}\nSubject: ${m.subject}\nDate: ${m.date}\n${(m.text || "").slice(0, 1500)}`).join("\n\n");
    const { results } = await ask({ system: SYSTEM, prompt, schema: SCHEMA });
    for (const r of results) {
      const m = batch[r.email];
      if (!m) continue;
      // Small models sometimes mix up ids; fall back to our own company match.
      const job_id = tracked[r.job_id] ? r.job_id : matchJob(m, tracked);
      out.push({ ...r, job_id, emailId: m.id, subject: m.subject, date: m.date });
    }
  }
  return out;
}

// Apply what the emails said. Never moves a job backwards (an offer stays an offer).
function applyOutcomes(tracked, results) {
  const changes = [];
  const order = [...results].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (const r of order) {
    const e = tracked[r.job_id];
    if (!e || r.outcome === "other") continue;
    let status = e.status;
    if (r.outcome === "rejected" && e.status !== "offer") status = "rejected";
    else if (["applied", "interview", "offer"].includes(r.outcome) && RANK[r.outcome] > (e.reached || RANK[e.status] || 0)) status = r.outcome;
    else if (r.outcome === "applied" && e.status === "ghosted") status = "applied";
    if (status === e.status) continue;
    tracked[r.job_id] = {
      ...e, status, date: new Date(r.date || Date.now()).toLocaleDateString(),
      reached: Math.max(e.reached || 0, RANK[status] === undefined ? 0 : (status === "rejected" ? 1 : RANK[status])),
      lastEmail: { subject: String(r.subject || "").slice(0, 120), date: r.date },
    };
    changes.push(`${e.job.company} — ${e.job.title}: ${e.status} → ${status} (${r.reason})`);
  }
  return changes;
}

// Applied long ago and no news since? Call it ghosted.
function markGhosted(tracked, days = 30, now = Date.now()) {
  const changes = [];
  for (const [id, e] of Object.entries(tracked)) {
    if (e.status !== "applied") continue;
    const when = Date.parse(e.appliedAt || e.date);
    if (!when || now - when < days * 864e5) continue;
    tracked[id] = { ...e, status: "ghosted" };
    changes.push(`${e.job.company} — ${e.job.title}: no reply in ${days}+ days → ghosted`);
  }
  return changes;
}

// Download email headers from Gmail, then the full text of only the ones that mention your companies.
async function fetchEmails({ user, pass, since, seen }) {
  const { ImapFlow } = require("imapflow");
  const { simpleParser } = require("mailparser");
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false });
  await client.connect();
  const lock = await client.getMailboxLock(process.env.KAIRO_MAILBOX || "INBOX", { readOnly: true });
  const heads = [];
  try {
    for await (const msg of client.fetch({ since }, { uid: true, envelope: true })) {
      const id = String(msg.uid);
      if (seen.has(id)) continue;
      const from = (msg.envelope.from || []).map(f => `${f.name || ""} <${f.address || ""}>`).join(", ");
      heads.push({ id, uid: msg.uid, from, subject: msg.envelope.subject || "", date: msg.envelope.date?.toISOString?.() || "" });
    }
    return { heads, async full(list) {
      const out = [];
      for (const h of list) {
        const msg = await client.fetchOne(String(h.uid), { source: true }, { uid: true });
        const parsed = await simpleParser(msg.source);
        out.push({ ...h, text: (parsed.text || "").replace(/\s+/g, " ").slice(0, 4000) });
      }
      return out;
    }, async close() { lock.release(); await client.logout(); } };
  } catch (e) { lock.release(); await client.logout(); throw e; }
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find(a => !a.startsWith("--"));
  const dry = args.includes("--dry-run");
  const ghostDays = Number(args[args.indexOf("--ghost-days") + 1]) || 30;
  if (!file) throw new Error("Give the backup file from the site: npm run inbox -- my-applications.json");
  const user = process.env.KAIRO_GMAIL, pass = (process.env.KAIRO_GMAIL_APP_PASSWORD || "").replace(/\s/g, "");
  if (!user || !pass) throw new Error("Add KAIRO_GMAIL and KAIRO_GMAIL_APP_PASSWORD to apply/.env (see README).");
  const useAI = !args.includes("--rules") && await aiReady({ quiet: true });
  console.log(useAI ? "Sorting emails with your local AI." : "Sorting emails with built-in rules (free, no AI).");

  const tracked = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!openJobs(tracked).length) return console.log("No applied jobs to check yet.");
  const statePath = path.join(__dirname, ".inbox-seen.json");
  const seen = new Set(fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : []);
  const earliest = Math.min(...openJobs(tracked).map(([, e]) => Date.parse(e.appliedAt || e.date) || Date.now()));
  const since = new Date(Math.max(earliest - 2 * 864e5, Date.now() - 180 * 864e5));

  console.log(`Reading Gmail since ${since.toDateString()} (read-only)…`);
  const box = await fetchEmails({ user, pass, since, seen });
  let changes = [];
  try {
    const matches = candidateEmails(box.heads, tracked);
    console.log(`${box.heads.length} new email(s), ${matches.length} mention a company you applied to.`);
    const emails = await box.full(matches);
    let results = [];
    if (emails.length) {
      try { results = useAI ? await classify(emails, tracked) : ruleClassify(emails, tracked); }
      catch (e) { console.log("Local AI failed, using rules instead:", e.message); results = ruleClassify(emails, tracked); }
    }
    changes = applyOutcomes(tracked, results);
    box.heads.forEach(h => seen.add(h.id));
  } finally { await box.close(); }
  changes.push(...markGhosted(tracked, ghostDays));

  console.log(changes.length ? "\n" + changes.join("\n") : "\nNo changes.");
  if (dry) return console.log("\n(dry run: nothing saved)");
  fs.writeFileSync(file, JSON.stringify(tracked, null, 2));
  fs.writeFileSync(statePath, JSON.stringify([...seen]));
  console.log(`\nSaved. On the site: Tracked > Restore > ${path.basename(file)}`);
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { companyWords, candidateEmails, matchJob, ruleOutcome, ruleClassify, classify, applyOutcomes, markGhosted };
