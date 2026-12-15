const test = require("node:test");
const assert = require("node:assert");
const n = require("../scripts/normalize");
const { matches, fieldOf } = require("../site/filter");
const { flowLinks } = require("../site/sankey");
const r = require("../site/resume");

const base = { keywords: "", exclude: "", locations: "", types: [], minPay: 0, hideUnknownPay: false };
const job = { title: "Software Engineering Intern", company: "Acme", category: "Software", locations: ["San Jose, CA"], type: "internship", payMin: 30, payMax: 40 };

test("filters", () => {
  assert.ok(matches(job, { ...base, keywords: "math, software", locations: "san jose", minPay: 35 }));
  assert.ok(!matches(job, { ...base, locations: "Austin" }));
  assert.ok(!matches(job, { ...base, minPay: 45 }));
  assert.ok(!matches(job, { ...base, exclude: "intern" }));
  assert.ok(!matches({ ...job, title: "HTML Developer", category: "" }, { ...base, keywords: "ml" }));
  assert.ok(matches({ ...job, payMax: null }, { ...base, minPay: 20 }));
  assert.ok(!matches({ ...job, payMax: null }, { ...base, minPay: 20, hideUnknownPay: true }));
});

test("company website from job link", () => {
  assert.equal(n.companyDomain("https://jobs.apple.com/en-us/details/1"), "apple.com");
  assert.equal(n.companyDomain("https://nvidia.wd5.myworkdayjobs.com/x", "NVIDIA"), "nvidia.com");
  assert.equal(n.companyDomain("https://psu.wd1.myworkdayjobs.com/x", "Penn State University"), "");
  assert.equal(n.companyDomain("https://job-boards.greenhouse.io/acme/jobs/1"), "");
  assert.equal(n.companyDomain("https://careers.example.co.uk/job"), "example.co.uk");
});

test("job type and pay", () => {
  assert.equal(n.jobType("Internal Tools Engineer"), "full-time");
  assert.equal(n.jobType("Sales Associate", "Part-time"), "part-time");
  assert.equal(n.hourly(104000, "1 YEAR"), 50);
  assert.equal(n.hourly(104000, "per-year-salary"), 50);
  assert.deepEqual(n.payFromText("Pay: $25 - $30 per hour"), { payMin: 25, payMax: 30 });
  assert.deepEqual(n.payFromText("We raised $50 million"), { payMin: null, payMax: null });
});

test("sources become the same shape", () => {
  const g = n.fromGreenhouse({ jobs: [{ id: 1, title: "Lab Intern", location: { name: "Remote" }, content: "&lt;p&gt;$22/hr&lt;/p&gt;", updated_at: "2026-12-01T00:00:00Z", absolute_url: "https://x.test" }] }, "acme")[0];
  const l = n.fromLever([{ id: "a", text: "Engineer", categories: { location: "NYC" }, salaryRange: { currency: "USD", min: 83200, max: 104000, interval: "per-year-salary" }, createdAt: 0, hostedUrl: "https://x.test" }], "acme")[0];
  const a = n.fromAshby({ jobs: [{ title: "Intern", location: "SF", jobUrl: "https://x.test", compensation: { summaryComponents: [{ compensationType: "Salary", currencyCode: "USD", interval: "1 HOUR", minValue: 40, maxValue: 50 }] } }] }, "acme")[0];
  assert.equal(g.payMax, 22);
  assert.equal(l.payMin, 40);
  assert.equal(a.payMax, 50);
  assert.equal(n.fromSimplify([{ active: false, is_visible: true }], "internship").length, 0);
});

test("flow chart counts", () => {
  const e = (status, reached) => ({ status, reached });
  const { applied, links } = flowLinks([e("saved"), e("applied"), e("rejected"), e("rejected", 2), e("interview"), e("offer"), e("rejected", 3), e("ghosted")]);
  assert.equal(applied, 7);
  const get = (s, t) => (links.find(l => l[0] === s && l[1] === t) || [, , 0])[2];
  assert.equal(get("applied", "interviews"), 4);
  assert.equal(get("applied", "noReply"), 1);
  assert.equal(get("applied", "rejected"), 1);
  assert.equal(get("interviews", "offers"), 2);
  assert.equal(get("interviews", "rejectedLate"), 1);
  assert.equal(get("interviews", "interviewing"), 1);
  assert.equal(get("applied", "ghosted"), 1);
});

test("resume matching", () => {
  const p = r.profileFromText("Community college student. Skills: Python, SQL, C++, Git. Coursework: Linear Algebra, Differential Equations, Statistics.");
  assert.ok(p.student && !p.phd);
  assert.ok(p.skills.includes("c++") && p.skills.includes("python") && p.skills.includes("linear algebra"));
  assert.ok(!r.hasTerm("html developer", "ml"));
  const job = (title, type = "internship", category = "") => ({ title, type, category });
  const swe = r.scoreJob(job("Software Engineering Intern", "internship", "Software"), p);
  const quant = r.scoreJob(job("Quantitative Research Intern", "internship", "Quant"), p);
  const senior = r.scoreJob(job("Senior Software Engineer", "full-time", "Software"), p);
  const phd = r.scoreJob(job("PhD Research Scientist Intern", "internship", "AI/ML/Data"), p);
  const nurse = r.scoreJob(job("Registered Nurse", "full-time"), p);
  assert.ok(swe > senior && quant > nurse && swe > phd, JSON.stringify({ swe, quant, senior, phd, nurse }));
  assert.equal(r.profileFromText("I like cooking").skills.length, 0);
});

test("fields, with math and quant", () => {
  assert.equal(fieldOf({ title: "Quantitative Research Intern" }), "math");
  assert.equal(fieldOf({ title: "Actuarial Analyst Intern" }), "math");
  assert.equal(fieldOf({ title: "Mathematical Statistician" }), "math");
  assert.equal(fieldOf({ title: "Software Engineer", math: true }), "math");     // from a quant firm's board
  assert.equal(fieldOf({ title: "Research Intern", category: "Quant" }), "math");
  assert.equal(fieldOf({ title: "Data Analyst Intern" }), "data");
  assert.equal(fieldOf({ title: "Barista" }), "other");
  assert.notEqual(fieldOf({ title: "Quantum Computing Research Intern" }), "math");
  assert.ok(matches({ title: "Quant Trader", locations: [], type: "full-time" }, { ...base, field: "math" }));
  assert.ok(!matches({ title: "Web Developer", locations: [], type: "full-time" }, { ...base, field: "math" }));
});

test("apply-by dates", () => {
  const n2 = require("../scripts/normalize");
  const now = Date.parse("2026-12-14");
  assert.equal(n2.deadlineFromText("Applications close January 15, 2027.", now), "2027-01-15");
  assert.equal(n2.deadlineFromText("Deadline to apply: Feb 1st", now), "2027-02-01");
  assert.equal(n2.deadlineFromText("The posting will close on 2027-02-20.", now), "2027-02-20");
  assert.equal(n2.deadlineFromText("Our deadline-driven team ships on March 3.", now), "");
  assert.equal(n2.deadlineFromText("We review applications on a rolling basis.", now), "");
  const u = n2.fromUsajobs({ SearchResult: { SearchResultItems: [{ MatchedObjectDescriptor: {
    PositionID: "X1", PositionTitle: "Student Trainee (Mathematics)", OrganizationName: "Naval Research Laboratory",
    PositionLocationDisplay: "Washington, DC", PositionURI: "https://www.usajobs.gov/job/1",
    PublicationStartDate: "2026-12-01T00:00:00", ApplicationCloseDate: "2027-01-09T23:59:59",
    PositionRemuneration: [{ MinimumRange: "20.5", MaximumRange: "26", RateIntervalCode: "PH" }], PositionSchedule: [{ Name: "Part-time" }],
  } }] } })[0];
  assert.deepEqual([u.type, u.deadline, u.payMin, u.payMax, u.math, u.company], ["internship", "2027-01-09", 20.5, 26, true, "Naval Research Laboratory"]);
});
