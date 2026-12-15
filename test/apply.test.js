// Browser test for the form filler. Run: npm run test:apply
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { chromium } = require("playwright");
const { formUrl, fillPage } = require("../apply/apply");

const profile = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", phone: "555-0100", school: "De Anza", currentCompany: "", linkedin: "https://linkedin.com/in/ada", github: "https://github.com/ada", resume: path.join(__dirname, "fixtures/resume.pdf") };
const answers = { "how did you hear": "Company website" };
const fixture = name => "file://" + path.join(__dirname, "fixtures", name);

test("form addresses", () => {
  assert.equal(formUrl("https://jobs.lever.co/acme/123"), "https://jobs.lever.co/acme/123/apply");
  assert.equal(formUrl("https://jobs.ashbyhq.com/acme/abc"), "https://jobs.ashbyhq.com/acme/abc/application");
  assert.equal(formUrl("https://x.test/job"), "https://x.test/job");
});

test("fills safe fields and leaves the rest", async () => {
  const browser = await chromium.launch({ executablePath: process.env.KAIRO_CHROME || undefined });
  const page = await browser.newPage();
  try {
    await page.goto(fixture("lever.html"));
    let r = await fillPage(page, profile, answers);
    const v = sel => page.inputValue(sel);
    assert.equal(await v("[name=name]"), "Ada Lovelace");
    assert.equal(await v("[name=email]"), "ada@example.com");
    assert.equal(await v("[name='urls[LinkedIn]']"), profile.linkedin);
    assert.equal(await v("[name='urls[GitHub]']"), profile.github);
    assert.equal(await v("[name='cards[q1]']"), "");          // work authorization: yours to answer
    assert.equal(await v("[name='eeo[gender]']"), "");        // demographics: never
    assert.equal(await v("[name='cards[q2]']"), "web");       // your own saved answer
    assert.equal(await v("[name='cards[q3]']"), "");          // essays: never
    assert.equal(await page.locator("[name=resume]").evaluate(e => e.files.length), 1);
    assert.equal(r.missing, 2);

    await page.goto(fixture("greenhouse.html"));
    await page.getByRole("link", { name: /^apply/i }).click();
    r = await fillPage(page, profile, answers);
    assert.equal(await v("#first_name"), "Ada");
    assert.equal(await v("#last_name"), "Lovelace");
    assert.equal(await v("#phone"), "already here");          // never overwrite
    assert.equal(await v("#school"), "De Anza");
    assert.equal(await v("#veteran"), "");
    assert.equal(await v("#sponsor"), "");
    assert.equal(await page.locator("#resume").evaluate(e => e.files.length), 1);
    assert.equal(await page.locator("#cover").evaluate(e => e.files.length), 0);
  } finally { await browser.close(); }
});

test("local AI drafts open questions, never legal ones", async () => {
  const { setTransport } = require("../apply/ai");
  const { draftAnswers } = require("../apply/draft");
  let sent, url;
  setTransport(async (u, opts) => {
    url = u; sent = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ answers: [{ index: 0, answer: "I love building things in Python." }] }) } }) };
  });
  const browser = await chromium.launch({ executablePath: process.env.KAIRO_CHROME || undefined });
  const page = await browser.newPage();
  try {
    await page.goto(fixture("lever.html"));
    const job = { title: "SWE Intern", company: "Acme" };
    const r = await fillPage(page, profile, answers, { draft: ({ questions }) => draftAnswers({ resume: "Python, SQL", job, questions }) });
    assert.equal(r.questions, 1);                                   // only "Why do you want to work here?"
    assert.equal(r.drafted, 1);
    assert.equal(await page.inputValue("[name='cards[q3]']"), "I love building things in Python.");
    assert.equal(await page.inputValue("[name='cards[q1]']"), "");  // work authorization untouched
    assert.ok(url.startsWith("http://localhost:11434/api/chat"));        // your own computer, not a company
    assert.ok(sent.format.properties.answers && sent.model && sent.stream === false);
    assert.ok(sent.messages[0].content.includes("Never invent"));
    assert.ok(sent.messages[1].content.includes("Why do you want to work here?"));
  } finally { await browser.close(); }
});
