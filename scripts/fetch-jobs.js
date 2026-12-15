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

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

async function main() {
  const tasks = sources.simplify.map(s => [s.url, async () => n.fromSimplify(await getJson(s.url), s.type)]);
  for (const [kind, [url, convert]] of Object.entries(BOARDS))
    for (const c of sources[kind] || []) tasks.push([`${kind}: ${c}`, async () => convert(await getJson(url(c)), c)]);

  const results = await Promise.allSettled(tasks.map(([, run]) => run()));
  const jobs = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") { jobs.push(...r.value); console.log("ok  ", r.value.length, tasks[i][0]); }
    else console.warn("FAIL", tasks[i][0], r.reason.message);
  });
  if (!jobs.length) throw new Error("No jobs downloaded from any source.");
  // Jobs from company boards already have their description: turn it into skills, then drop the text.
  for (const j of jobs) if (j._text !== undefined) { j.skills = skillsIn(j._text + " " + j.title); delete j._text; }
  if (!process.env.KAIRO_SKIP_DESCRIPTIONS) await enrich(jobs.filter(j => !j.skills), getJson, { log: console.log });
  jobs.sort((a, b) => b.posted.localeCompare(a.posted));
  const out = path.join(__dirname, "..", "site", "jobs.json");
  fs.writeFileSync(out, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), jobs }));
  console.log("Saved", jobs.length, "jobs");
}
main().catch(e => { console.error(e.message); process.exit(1); });
