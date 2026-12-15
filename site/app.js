// Settings and tracked jobs stay in this browser (localStorage). Nothing is sent anywhere.
const $ = id => document.getElementById(id);
const STATUSES = ["saved", "applied", "interview", "offer", "rejected", "ghosted"];
const PAGE = 50;

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { $("note").textContent = "This browser is not saving data."; }
}

let jobs = [];
let tracked = load("tracked", {});   // { jobId: {job, status, date} }
let view = "find";
let profile = load("resume", null);   // only the skills list is saved, never the resume itself
let scores = new Map();
function rescore() { scores = new Map(profile ? jobs.map(j => [j.id, scoreJob(j, profile)]) : []); }
let shown = PAGE;

function settings() {
  return {
    field: $("field").value,
    keywords: $("keywords").value,
    exclude: $("exclude").value,
    locations: $("locations").value,
    types: [...document.querySelectorAll("[name=type]:checked")].map(c => c.value),
    minPay: Number($("minPay").value) || 0,
    hideUnknownPay: $("hideUnknownPay").checked,
  };
}

function restoreSettings() {
  const s = load("settings", null);
  if (!s) return;
  for (const k of ["keywords", "exclude", "locations"]) $(k).value = s[k] || "";
  $("field").value = s.field || "all";
  $("minPay").value = s.minPay || "";
  $("hideUnknownPay").checked = !!s.hideUnknownPay;
  document.querySelectorAll("[name=type]").forEach(c => c.checked = s.types.includes(c.value));
}

// Build elements with textContent so text from job boards can never run as code.
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function setStatus(job, status) {
  const before = tracked[job.id];
  if (!status) delete tracked[job.id];
  // "reached" remembers the furthest step, so a rejection after an interview still counts the interview.
  else tracked[job.id] = { ...before, job, status, date: new Date().toLocaleDateString(),
    appliedAt: before?.appliedAt || (status !== "saved" ? new Date().toISOString() : undefined),
    reached: Math.max(before ? reachedOf(before) : 0, reachedOf({ status })) };
  save("tracked", tracked);
  render();
}

function card(job) {
  const entry = tracked[job.id];
  const box = el("article", "", entry ? "is-" + entry.status : "");
  // Company initial on a colour picked from the company name.
  const badge = el("span", (job.company || "?").charAt(0).toUpperCase(), "badge");
  badge.style.setProperty("--hue", [...(job.company || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0));
  badge.setAttribute("aria-hidden", "true");
  // Company logo from the company's website icon. Keeps the letter if none is found.
  if (job.domain) {
    const img = new Image();
    img.alt = ""; img.referrerPolicy = "no-referrer";
    img.onload = () => { if (img.naturalWidth > 16) { badge.replaceChildren(img); badge.classList.add("has-logo"); } };
    img.src = "https://www.google.com/s2/favicons?sz=64&domain=" + encodeURIComponent(job.domain);
  }
  const info = el("div", "", "info");
  const title = el("h2");
  if (/^https?:\/\//i.test(job.url || "")) {
    const a = el("a", job.title);
    a.href = job.url; a.target = "_blank"; a.rel = "noopener";
    title.append(a);
  } else title.textContent = job.title;
  const places = (job.locations || []).slice(0, 2).join("; ");
  const date = job.posted ? new Date(job.posted + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  const pay = job.payMax != null ? "$" + (job.payMin === job.payMax ? job.payMax : job.payMin + "–" + job.payMax) + "/hr" : "";
  info.append(title, el("p", [job.company, places].filter(Boolean).join(" · "), "where"));
  if (view === "tracked" && entry?.lastEmail?.subject) info.append(el("p", "✉ " + entry.lastEmail.subject, "mail muted"));
  const side = el("div", "", "side");
  if (pay) side.append(el("span", pay, "pay"));
  if (job.deadline) {
    const days = Math.round((new Date(job.deadline + "T23:59") - Date.now()) / 864e5);
    const when = new Date(job.deadline + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
    side.append(el("span", "Apply by " + when, "due" + (days <= 7 ? " soon" : "")));
  }
  const fit = scores.get(job.id);
  if (fit != null && view === "find") side.append(el("span", fit + "%", "fit " + (fit >= 70 ? "great" : fit >= 40 ? "good" : "low")));
  if (date) side.append(el("span", date, "muted"));
  const select = el("select");
  select.setAttribute("aria-label", "Status for " + job.title);
  for (const s of ["", ...STATUSES]) select.add(new Option(s ? s[0].toUpperCase() + s.slice(1) : "Track", s));
  select.value = entry ? entry.status : "";
  select.onchange = () => setStatus(job, select.value);
  side.append(select);
  box.append(badge, info, side);
  return box;
}

function palette() {
  const dark = document.documentElement.style.colorScheme === "dark";
  return dark
    ? { bg: "#1c1c1e", text: "#f5f5f7", sub: "#98989d", applied: "#8e8e93", interview: "#0a84ff", offer: "#30d158", rejected: "#ff453a", quiet: "#636366", pending: "#64d2ff", ghost: "#bf5af2" }
    : { bg: "#ffffff", text: "#1d1d1f", sub: "#6e6e73", applied: "#8e8e93", interview: "#0071e3", offer: "#34c759", rejected: "#ff3b30", quiet: "#c7c7cc", pending: "#5ac8fa", ghost: "#af52de" };
}

let chart = null;
function drawFlow() {
  const { applied, links } = flowLinks(Object.values(tracked));
  $("save-chart").hidden = !applied;
  if (!applied) { chart = null; $("flow-chart").replaceChildren(el("p", "Your chart appears after your first application.", "muted empty")); return; }
  chart = drawSankey($("flow-chart"), links, palette());
}
$("save-chart").onclick = () => chart && saveSankey(chart);
addEventListener("resize", () => { if (view === "tracked") drawFlow(); });

function render() {
  const list = view === "find"
    ? jobs.filter(j => matches(j, settings()))
    : Object.values(tracked).map(e => e.job);
  const sort = $("sort").value;
  if (view === "find" && profile && sort === "match")
    list.sort((a, b) => (scores.get(b.id) || 0) - (scores.get(a.id) || 0) || (b.posted || "").localeCompare(a.posted || ""));
  if (view === "find" && sort === "due")   // jobs with a deadline first, soonest first
    list.sort((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"));
  $("sort").hidden = view !== "find";
  $("sort").options[0].hidden = !profile;
  if (!profile && sort === "match") $("sort").value = "new";
  $("count").textContent = view === "find" ? `${list.length.toLocaleString()} jobs` : `${list.length} tracked`;
  $("list").replaceChildren(...list.slice(0, shown).map(card));
  if (!list.length) $("list").append(el("p", view === "find" ? "No matches." : "Nothing tracked yet."));
  $("more").hidden = list.length <= shown;
  $("tracked-tools").hidden = view !== "tracked";
  $("flow").hidden = view !== "tracked";
  if (view === "tracked") drawFlow();
  $("filters").hidden = view !== "find";
  $("tab-find").setAttribute("aria-pressed", view === "find");
  $("tab-tracked").setAttribute("aria-pressed", view === "tracked");
}

$("filters").oninput = () => { save("settings", settings()); shown = PAGE; render(); };
$("filters").onsubmit = e => e.preventDefault();
$("tab-find").onclick = () => { view = "find"; shown = PAGE; render(); };
$("tab-tracked").onclick = () => { view = "tracked"; shown = PAGE; render(); };
$("more").onclick = () => { shown += PAGE; render(); };

// Add a job you found somewhere else.
$("add").onsubmit = e => {
  e.preventDefault();
  const f = new FormData(e.target);
  setStatus({ id: "manual-" + Date.now(), title: f.get("title"), company: f.get("company"), url: f.get("url"), locations: [], type: "added by you" }, "saved");
  e.target.reset();
};

$("export").onclick = () => {
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(tracked, null, 2)], { type: "application/json" }));
  a.download = "my-applications.json";
  a.click();
};

$("import").onchange = async e => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    for (const [id, v] of Object.entries(data)) if (v.job && STATUSES.includes(v.status)) tracked[id] = v;
    save("tracked", tracked);
    render();
  } catch { $("note").textContent = "That file could not be read."; }
};

// Light or dark. Follows the device until you press the button.
const darkDevice = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const t = load("theme", "") || (darkDevice.matches ? "dark" : "light");
  document.documentElement.style.colorScheme = t;
  $("theme").textContent = t === "dark" ? "☀︎" : "☾";
  $("theme").setAttribute("aria-label", t === "dark" ? "Light mode" : "Dark mode");
}
$("theme").onclick = () => { save("theme", document.documentElement.style.colorScheme === "dark" ? "light" : "dark"); applyTheme(); render(); };
darkDevice.onchange = () => { applyTheme(); render(); };
applyTheme();

function showProfile() {
  $("resume-info").hidden = !profile;
  document.querySelector(".upload").firstChild.textContent = profile ? "Use a different resume" : "Match my resume";
  $("skills").replaceChildren(...(profile ? profile.skills.slice(0, 14).map(s => el("span", s, "chip-s")) : []));
  if (profile && !profile.skills.length) $("skills").append(el("span", "No skills found. Try a text-based PDF.", "muted"));
}
$("resume").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  $("note").textContent = "Reading resume…";
  try {
    profile = profileFromText(await readResume(file));
    save("resume", profile);
    $("sort").value = "match";
    rescore(); showProfile(); shown = PAGE; render();
    $("note").textContent = "";
  } catch (err) { $("note").textContent = err.message; }
  e.target.value = "";
};
$("resume-clear").onclick = () => { profile = null; try { localStorage.removeItem("resume"); } catch {} rescore(); showProfile(); render(); };
$("sort").onchange = () => { shown = PAGE; render(); };

// The Chrome extension opens Kairo with ?add=1&title=...&url=... to track a job you just applied to.
function addFromLink() {
  const q = new URLSearchParams(location.search);
  if (!q.get("add")) return;
  const url = q.get("url") || "";
  const raw = (q.get("title") || "Job application").trim();
  // Page titles look like "Job Application for Software Intern at Acme" or "Software Intern - Acme".
  const m = raw.match(/^(?:job application for\s+)?(.+?)\s+(?:at|@|[-–|])\s+([^|–-]+?)(?:\s*[|–-].*)?$/i);
  let host = ""; try { host = new URL(url).hostname.replace(/^www\./, ""); } catch {}
  const job = { id: "ext-" + (url || raw), title: m ? m[1] : raw, company: m ? m[2] : host, url, locations: [], type: "added by you" };
  const status = STATUSES.includes(q.get("status")) ? q.get("status") : "applied";
  setStatus(job, status);
  view = "tracked";
  history.replaceState(null, "", location.pathname);
}

async function start() {
  restoreSettings();
  addFromLink();
  showProfile();
  try {
    const data = window.JOB_DATA || await (await fetch("jobs.json")).json();
    jobs = data.jobs;
    rescore();
    $("note").textContent = "Updated " + new Date(data.updated + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch { $("note").textContent = "No job data yet. Run: npm run fetch"; }
  render();
}
start();
