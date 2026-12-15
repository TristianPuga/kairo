// Inbox tracker logic. No email, AI or network needed.
const test = require("node:test");
const assert = require("node:assert");
const ib = require("../apply/inbox");

const job = (company, title) => ({ id: company, company, title });
const fresh = () => ({
  a: { job: job("Tesla", "Test Software Intern"), status: "applied", appliedAt: "2026-11-01T00:00:00Z", reached: 1 },
  b: { job: job("Hewlett Packard Enterprise", "Cloud Intern"), status: "applied", appliedAt: "2026-12-10T00:00:00Z", reached: 1 },
  c: { job: job("Apple", "Specialist"), status: "interview", appliedAt: "2026-11-20T00:00:00Z", reached: 2 },
  d: { job: job("Stripe", "SWE Intern"), status: "offer", appliedAt: "2026-10-01T00:00:00Z", reached: 3 },
  e: { job: job("Acme Labs", "Old"), status: "applied", appliedAt: "2026-10-01T00:00:00Z", reached: 1 },
});

test("company words", () => {
  assert.deepEqual(ib.companyWords("Hewlett Packard Enterprise"), ["hewlett packard enterprise", "hewlett"]);
  assert.deepEqual(ib.companyWords("The Aerospace Corporation"), ["the aerospace corporation", "aerospace"]);
});

test("only emails about your companies are checked", () => {
  const emails = [
    { id: "1", from: "Tesla Recruiting <no-reply@tesla.com>", subject: "Your application", text: "" },
    { id: "2", from: "Newsletter <news@shop.com>", subject: "50% off", text: "" },
    { id: "3", from: "no-reply@greenhouse-mail.io", subject: "Next steps", text: "Thanks for applying to Hewlett Packard Enterprise" },
  ];
  assert.deepEqual(ib.candidateEmails(emails, fresh()).map(m => m.id), ["1", "3"]);
});

test("outcomes update the tracker and never go backwards", async () => {
  const t = fresh();
  const emails = [
    { id: "1", from: "Tesla", subject: "Interview invitation", date: "2026-12-12T00:00:00Z", text: "" },
    { id: "2", from: "Apple", subject: "Update on your application", date: "2026-12-13T00:00:00Z", text: "" },
    { id: "3", from: "Stripe", subject: "Interview", date: "2026-12-13T00:00:00Z", text: "" },
  ];
  const fake = async ({ prompt, schema }) => {
    assert.ok(prompt.includes("Tesla") && schema.properties.results);
    return { results: [
      { email: 0, job_id: "a", outcome: "interview", reason: "invited to phone screen" },
      { email: 1, job_id: "c", outcome: "rejected", reason: "not moving forward" },
      { email: 2, job_id: "d", outcome: "interview", reason: "old thread" },
    ] };
  };
  const results = await ib.classify(emails, t, fake);
  const changes = ib.applyOutcomes(t, results);
  assert.equal(t.a.status, "interview"); assert.equal(t.a.reached, 2); assert.equal(t.a.lastEmail.subject, "Interview invitation");
  assert.equal(t.c.status, "rejected"); assert.equal(t.c.reached, 2);   // the chart still shows the interview
  assert.equal(t.d.status, "offer");                                     // never downgraded
  assert.equal(changes.length, 2);
});

test("ghosted after N days of silence", () => {
  const t = fresh();
  const changes = ib.markGhosted(t, 30, Date.parse("2026-12-14T00:00:00Z"));
  assert.equal(t.a.status, "ghosted"); assert.equal(t.e.status, "ghosted");
  assert.equal(t.b.status, "applied"); assert.equal(t.c.status, "interview");
  assert.equal(changes.length, 2);
});

test("free rules read real-style recruiter emails", () => {
  const o = (subject, text) => ib.ruleOutcome({ subject, text })[0];
  assert.equal(o("Thank you for applying to Tesla", "We have received your application. If your background is a fit, we will reach out about an interview."), "applied");
  assert.equal(o("Your application to Apple", "Thank you for applying. Unfortunately, we have decided to move forward with other candidates."), "rejected");
  assert.equal(o("Next steps", "Thanks for applying! We'd like to schedule a 30-minute phone screen. Please share your availability."), "interview");
  assert.equal(o("Coding assessment", "Please complete the HackerRank challenge within 5 days."), "interview");
  assert.equal(o("Congratulations!", "We are thrilled to offer you the Software Engineering Intern position. Your offer letter is attached."), "offer");
  assert.equal(o("New jobs for you", "10 new internships match your search"), "other");
});

test("emails map to the right job, even at the same company", () => {
  const t = fresh();
  t.f = { job: job("Tesla", "Manufacturing Test Software Intern"), status: "applied", appliedAt: "2026-12-01T00:00:00Z", reached: 1 };
  t.a.job.title = "Data Analyst Intern";
  assert.equal(ib.matchJob({ from: "Tesla", subject: "Manufacturing Test Software Intern - next steps", text: "" }, t), "f");
  assert.equal(ib.matchJob({ from: "Tesla", subject: "Data Analyst Intern update", text: "" }, t), "a");
  assert.equal(ib.matchJob({ from: "Snapchat <no-reply@snap.com>", subject: "hi", text: "" }, t), "");
  const res = ib.ruleClassify([{ id: "9", from: "Tesla Recruiting", subject: "Data Analyst Intern", text: "Unfortunately we will not be moving forward." }], t);
  ib.applyOutcomes(t, res);
  assert.equal(t.a.status, "rejected"); assert.equal(t.f.status, "applied");
});
