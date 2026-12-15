// Free, private AI: talks to Ollama running on your own computer (https://ollama.com).
// Nothing is sent to any company. If Ollama isn't running, Kairo just skips the AI parts.
const fs = require("fs");
const path = require("path");

// Load apply/.env once (KEY=value lines). Real environment variables win.
(function loadEnv() {
  const file = path.join(__dirname, ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
})();

const HOST = (process.env.OLLAMA_HOST || "http://localhost:11434").replace(/\/$/, "");
const MODEL = process.env.KAIRO_MODEL || "llama3.2:3b";

let transport = (url, opts) => fetch(url, opts);
function setTransport(fn) { transport = fn; }   // tests swap in a fake

// Is Ollama running with the model downloaded? Prints a tip once if not.
let ready;
async function aiReady({ quiet = false } = {}) {
  if (ready !== undefined) return ready;
  try {
    const res = await transport(HOST + "/api/tags", { signal: AbortSignal.timeout(1500) });
    const names = (await res.json()).models.map(m => m.name);
    ready = names.some(n => n === MODEL || n.split(":")[0] === MODEL);
    if (!ready && !quiet) console.log(`Ollama is running but the model is missing. Run: ollama pull ${MODEL}`);
  } catch {
    ready = false;
    if (!quiet) console.log("Ollama isn't running, so AI features are off (see README to turn them on for free).");
  }
  return ready;
}

// Ask the local model and get back JSON that matches `schema`.
async function askJson({ system, prompt, schema }) {
  const res = await transport(HOST + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL, stream: false, format: schema,
      options: { temperature: 0.2 },
      messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Ollama error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return JSON.parse((await res.json()).message.content);
}

module.exports = { askJson, aiReady, setTransport, MODEL };
