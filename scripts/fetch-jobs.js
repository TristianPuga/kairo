// Downloads jobs from every source in sources.json and writes site/jobs.json.
const fs = require("fs");
const path = require("path");
const n = require("./normalize");
const { enrich, skillsIn } = require("./enrich");

const sources = require("../sources.json");

const BOARDS = {
  greenhouse: [c => `https://boards-api.greenhouse.io/v1/boards/${c}/jobs?content=true`, n.fromGreenhouse],
  lever: [c => `https://api.lever.co/v0/postings/${c}?mode=json`, n.fromLever],
  ashby: [c => `https://api.ashbyhq.com/posting-api/job-board/${c}?includeCompensation=true`, n.fromAshby],
};

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

async function main() {
  const tasks = sources.simplify.map(s => [s.url, async () => n.fromSimplify(await getJson(s.url), s.type)]);
  // A board is "name" or { board, name, domain, math }.
  for (const [kind, [url, convert]] of Object.entries(BOARDS))
    for (const entry of sources[kind] || []) {
      const s = typeof entry === "string" ? { board: entry } : entry;
      tasks.push([`${kind}: ${s.board}`, async () => convert(await getJson(url(s.board)), s.board).map(j => ({
        ...j, company: s.name || j.company, domain: s.domain || j.domain || "", ...(s.math ? { math: true } : {}),
      }))]);
    }
  const key = process.env.USAJOBS_KEY, email = process.env.USAJOBS_EMAIL;
  if (key && email && sources.usajobs) tasks.push(["usajobs: math series", async () =>
    n.fromUsajobs(await getJson(`https://data.usajobs.gov/api/search?JobCategoryCode=${sources.usajobs.series}&ResultsPerPage=500`,
      { Host: "data.usajobs.gov", "User-Agent": email, "Authorization-Key": key }))]);
  else console.log("skip usajobs (add USAJOBS_KEY and USAJOBS_EMAIL secrets to turn on)");

  const results = await Promise.allSettled(tasks.map(([, run]) => run()));
  const jobs = [], report = {};
  results.forEach((r, i) => {
    if (r.status === "fulfilled") { jobs.push(...r.value); report[tasks[i][0]] = r.value.length; console.log("ok  ", r.value.length, tasks[i][0]); }
    else { report[tasks[i][0]] = "failed: " + r.reason.message; console.warn("FAIL", tasks[i][0], r.reason.message); }
  });
  if (!jobs.length) throw new Error("No jobs downloaded from any source.");
  // Jobs from company boards already have their description: turn it into skills, then drop the text.
  for (const j of jobs) if (j._text !== undefined) { j.skills = skillsIn(j._text + " " + j.title); delete j._text; }
  if (!process.env.KAIRO_SKIP_DESCRIPTIONS) report.descriptions = (await enrich(jobs.filter(j => !j.skills), getJson, { log: console.log }));
  // Drop jobs whose apply-by date has passed, and blank deadlines.
  const today = new Date().toISOString().slice(0, 10);
  for (let i = jobs.length - 1; i >= 0; i--) {
    if (!jobs[i].deadline) delete jobs[i].deadline;
    else if (jobs[i].deadline < today) jobs.splice(i, 1);
  }
  report.withDeadline = jobs.filter(j => j.deadline).length;
  jobs.sort((a, b) => b.posted.localeCompare(a.posted));
  const out = path.join(__dirname, "..", "site", "jobs.json");
  fs.writeFileSync(out, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), jobs }));
  // A small public report so anyone can see which sources worked.
  fs.writeFileSync(path.join(__dirname, "..", "site", "sources-report.json"), JSON.stringify({ updated: new Date().toISOString(), total: jobs.length, sources: report }, null, 1));
  console.log("Saved", jobs.length, "jobs");
}
main().catch(e => { console.error(e.message); process.exit(1); });
