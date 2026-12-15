// Loads the real extension into Chromium and fills the practice forms. Run: npm run test:extension
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { chromium } = require("playwright");

test("extension fills forms and leaves sensitive questions alone", async () => {
  // Test copy that may also touch localhost (the real one asks only for job sites).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-ext-"));
  fs.cpSync(path.join(__dirname, "..", "extension"), dir, { recursive: true });
  const man = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json")));
  man.host_permissions.push("http://localhost/*");
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(man));

  const fixtures = path.join(__dirname, "fixtures");
  const server = http.createServer((req, res) => { const f = path.join(fixtures, path.basename(req.url)); if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); } res.end(fs.readFileSync(f)); });
  await new Promise(ok => server.listen(0, ok));
  const base = `http://localhost:${server.address().port}/`;

  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "kairo-prof-")), {
    headless: true, executablePath: process.env.KAIRO_CHROME || undefined,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, "--headless=new"],
  });
  try {
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
    await sw.evaluate(async () => chrome.storage.local.set({
      profile: { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", phone: "555-0100", school: "De Anza", linkedin: "https://linkedin.com/in/ada", github: "https://github.com/ada" },
      resume: { name: "resume.pdf", type: "application/pdf", data: btoa("%PDF-1.4 test") },
      answers: { "how did you hear": "Company website" },
    }));
    const fill = async url => {
      const page = await ctx.newPage();
      await page.goto(url);
      const r = await sw.evaluate(async u => { const [t] = await chrome.tabs.query({ url: u }); return fillTab(t.id); }, url);
      return [page, r];
    };

    let [page, r] = await fill(base + "lever.html");
    const v = s => page.inputValue(s);
    assert.equal(await v("[name=name]"), "Ada Lovelace");
    assert.equal(await v("[name=email]"), "ada@example.com");
    assert.equal(await v("[name='urls[GitHub]']"), "https://github.com/ada");
    assert.equal(await v("[name='cards[q1]']"), "");          // work authorization: yours
    assert.equal(await v("[name='eeo[gender]']"), "");        // demographics: never
    assert.equal(await v("[name='cards[q2]']"), "web");       // your saved answer
    assert.equal(await page.locator("[name=resume]").evaluate(e => e.files[0]?.name), "resume.pdf");
    assert.equal(r.missing, 2);

    [page, r] = await fill(base + "react.html");
    const state = await page.evaluate(() => window.state);
    assert.deepEqual(state, { em: "ada@example.com", fn: "Ada", cv: "resume.pdf" });   // the page "noticed" every value
    assert.equal(r.missing, 0);
    await page.screenshot({ path: path.join(os.tmpdir(), "kairo-ext-filled.png") });

    const id = sw.url().split("/")[2];
    const popup = await ctx.newPage();
    await popup.setViewportSize({ width: 360, height: 560 });
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await popup.click("#tab-info");
    await popup.screenshot({ path: path.join(os.tmpdir(), "kairo-ext-popup.png") });
  } finally { await ctx.close(); server.close(); }
});
