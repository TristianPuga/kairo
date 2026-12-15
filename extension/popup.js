const $ = id => document.getElementById(id);
const form = $("info");
let current = { title: "", url: "" };

async function load() {
  const { profile = {}, resume } = await chrome.storage.local.get(["profile", "resume"]);
  for (const el of form.elements) if (el.name) el.value = profile[el.name] || "";
  $("resume-name").textContent = resume ? "Resume: " + resume.name : "Add resume (PDF)";
  if (!profile.email) showInfo(true);   // first run: ask for info
}
function showInfo(on) {
  form.hidden = !on; $("main").hidden = on;
  $("tab-info").textContent = on ? "Back" : "Your info";
}
$("tab-info").onclick = () => showInfo(form.hidden);

form.onsubmit = async e => {
  e.preventDefault();
  const profile = Object.fromEntries([...form.elements].filter(el => el.name).map(el => [el.name, el.value.trim()]));
  await chrome.storage.local.set({ profile });
  showInfo(false);
  $("status").textContent = "Saved. Open a job application, then click.";
};

$("resume").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 4 * 1024 * 1024) { $("resume-name").textContent = "That file is over 4 MB."; return; }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  await chrome.storage.local.set({ resume: { name: file.name, type: file.type, data: btoa(bin) } });
  $("resume-name").textContent = "Resume: " + file.name;
};

$("fill").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  current = { title: tab.title || "", url: tab.url || "" };
  $("status").textContent = "Filling…";
  const r = await chrome.runtime.sendMessage({ type: "fill", tabId: tab.id });
  if (!r.ok) { $("status").textContent = "This page can't be filled (" + r.error + ")."; return; }
  if (!r.fields) { $("status").textContent = "No form here. Click the site's Apply button first, then try again."; return; }
  $("status").textContent = `Filled ${r.filled} field${r.filled === 1 ? "" : "s"}. ${r.missing ? r.missing + " still need you." : "Check everything, then submit."}`;
  $("after").hidden = false;
};

// Opens your Kairo site and adds this job as Applied.
$("track").onclick = async () => {
  const { profile = {} } = await chrome.storage.local.get("profile");
  const base = (profile.kairoUrl || "https://tristianpuga.github.io/kairo/").replace(/\/?$/, "/");
  const q = new URLSearchParams({ add: "1", title: current.title.slice(0, 120), url: current.url, status: "applied" });
  chrome.tabs.create({ url: base + "?" + q });
};

load();
