// Adds a short skills list (and pay, when posted) to jobs whose links go to Greenhouse, Lever or Ashby,
// by reading each company's public job board once. The full description is NOT stored, only the skills.
const n = require("./normalize");
const { TRACKS, hasTerm } = require("../site/resume");

const VOCAB = [...new Set(Object.values(TRACKS).flatMap(t => t.cues))];
function skillsIn(text) {
  const t = String(text || "").toLowerCase();
  return VOCAB.filter(term => hasTerm(t, term));
}

// Which board and job does a link point to?
function boardOf(url = "") {
  let m = url.match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/([\w-]+)\/jobs\/(\d+)/);
  if (m && m[1] !== "embed") return { kind: "greenhouse", board: m[1], id: m[2] };
  m = url.match(/greenhouse\.io\/embed\/job_app\?for=([\w-]+)&token=(\d+)/);
  if (m) return { kind: "greenhouse", board: m[1], id: m[2] };
  m = url.match(/jobs\.(?:eu\.)?lever\.co\/([\w.-]+)\/([0-9a-f-]{36})/);
  if (m) return { kind: "lever", board: m[1], id: m[2] };
  m = url.match(/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/);
  if (m) return { kind: "ashby", board: decodeURIComponent(m[1]), id: m[2] };
  return null;
}

const API = {
  greenhouse: b => `https://boards-api.greenhouse.io/v1/boards/${b}/jobs?content=true`,
  lever: b => `https://api.lever.co/v0/postings/${b}?mode=json`,
  ashby: b => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b)}?includeCompensation=true`,
};

// Turn one board's API reply into { jobId: { skills, payMin, payMax } }.
function readBoard(kind, board, data) {
  const out = {};
  if (kind === "greenhouse") for (const j of data.jobs || []) out[String(j.id)] = { raw: n.fromGreenhouse({ jobs: [j] }, board)[0] };
  if (kind === "lever") for (const j of data || []) out[j.id] = { raw: n.fromLever([j], board)[0] };
  if (kind === "ashby") for (const j of data.jobs || []) out[j.id] = { raw: n.fromAshby({ jobs: [j] }, board)[0] };
  for (const k in out) { const r = out[k].raw; out[k] = { skills: skillsIn(r._text + " " + r.title), payMin: r.payMin, payMax: r.payMax, deadline: r.deadline }; }
  return out;
}

// getJson(url) -> data. Fetches each board once, a few at a time. Failures are skipped.
async function enrich(jobs, getJson, { concurrency = 12, log = () => {} } = {}) {
  const want = new Map();
  for (const job of jobs) {
    const b = boardOf(job.url);
    if (!b) continue;
    const key = b.kind + ":" + b.board;
    if (!want.has(key)) want.set(key, { ...b, jobs: [] });
    want.get(key).jobs.push([job, b.id]);
  }
  const queue = [...want.values()];
  let ok = 0, failed = 0, added = 0;
  async function worker() {
    for (let item; (item = queue.shift());) {
      try {
        const info = readBoard(item.kind, item.board, await getJson(API[item.kind](item.board)));
        ok++;
        for (const [job, id] of item.jobs) {
          const hit = info[id];
          if (!hit) continue;
          job.skills = hit.skills; added++;
          if (hit.deadline && !job.deadline) job.deadline = hit.deadline;
          if (job.payMax == null && hit.payMax != null) { job.payMin = hit.payMin; job.payMax = hit.payMax; }
        }
      } catch { failed++; }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  log(`descriptions: ${added} jobs from ${ok} boards (${failed} boards failed)`);
  return { added, ok, failed };
}

module.exports = { boardOf, skillsIn, readBoard, enrich };
