// Job description reading, with saved sample replies instead of the internet.
const test = require("node:test");
const assert = require("node:assert");
const e = require("../scripts/enrich");
const r = require("../site/resume");

test("finds the board behind a job link", () => {
  assert.deepEqual(e.boardOf("https://job-boards.greenhouse.io/roboforce/jobs/5198791008"), { kind: "greenhouse", board: "roboforce", id: "5198791008" });
  assert.deepEqual(e.boardOf("https://boards.greenhouse.io/embed/job_app?for=acme&token=123"), { kind: "greenhouse", board: "acme", id: "123" });
  assert.equal(e.boardOf("https://boards.greenhouse.io/embed/job_app?token=8468964"), null);
  assert.equal(e.boardOf("https://jobs.lever.co/palantir/3f2b1c4d-1111-2222-3333-444455556666").kind, "lever");
  assert.equal(e.boardOf("https://jobs.ashbyhq.com/hoyoverse/1d684f49-4b83-4b89-8c4e-64ae3e972694/application?embed=true").board, "hoyoverse");
  assert.equal(e.boardOf("https://jobs.apple.com/en-us/details/1"), null);
});

test("adds skills and pay from the description", async () => {
  const jobs = [
    { id: "s1", title: "Software Engineer Intern", url: "https://job-boards.greenhouse.io/acme/jobs/11", payMax: null },
    { id: "s2", title: "Product Intern - Physical Trading Cards", url: "https://jobs.lever.co/cardco/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", payMax: null },
    { id: "s3", title: "Other", url: "https://example.com/job" },
    { id: "s4", title: "Data Intern", url: "https://job-boards.greenhouse.io/downco/jobs/1" },
  ];
  const replies = {
    "https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true": { jobs: [{ id: 11, title: "Software Engineer Intern", content: "&lt;p&gt;You will write Python and SQL, use Git, and know Linux. Pay: $40 - $48 per hour.&lt;/p&gt;", absolute_url: "x" }] },
    "https://api.lever.co/v0/postings/cardco?mode=json": [{ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", text: "Product Intern", categories: {}, descriptionPlain: "Help us sell collectible trading cards at hobby shops and conventions.", createdAt: 0, hostedUrl: "x" }],
  };
  const res = await e.enrich(jobs, async url => { if (!replies[url]) throw new Error("down"); return replies[url]; });
  assert.deepEqual(jobs[0].skills.sort(), ["git", "linux", "python", "software", "sql"]);
  assert.equal(jobs[0].payMax, 48);
  assert.ok(Array.isArray(jobs[1].skills));
  assert.equal(jobs[2].skills, undefined);
  assert.equal(jobs[3].skills, undefined);     // board was down: job keeps working without it
  assert.deepEqual([res.added, res.ok, res.failed], [2, 2, 1]);

  // The "Trading Cards" job no longer looks like a quant job once its description is read.
  const p = r.profileFromText("Student. Python, SQL, Git, statistics, trading, linear algebra.");
  const before = r.scoreJob({ title: jobs[1].title, type: "internship" }, p);
  const after = r.scoreJob({ title: jobs[1].title, type: "internship", skills: jobs[1].skills }, p);
  const swe = r.scoreJob({ title: jobs[0].title, type: "internship", category: "Software", skills: jobs[0].skills }, p);
  assert.ok(after < before && swe > after, JSON.stringify({ before, after, swe }));
});
