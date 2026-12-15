// Reads your resume in this browser (nothing is uploaded) and scores each job against it.

// Each track: words that show up in resumes, and words that show up in matching job titles.
const TRACKS = {
  software: {
    cues: ["python", "java", "javascript", "typescript", "c++", "c#", "golang", "rust", "react", "node.js", "html", "css", "git", "github", "linux", "sql", "api", "computer science", "software", "web development", "programming", "coding"],
    titles: ["software", "developer", "swe", "full stack", "full-stack", "frontend", "front end", "backend", "back end", "web", "mobile", "platform", "cloud", "devops", "infrastructure", "application"],
  },
  data: {
    cues: ["python", "sql", "pandas", "numpy", "excel", "tableau", "power bi", "statistics", "data analysis", "data science", "machine learning", "deep learning", "pytorch", "tensorflow", "analytics", "matlab", "regression"],
    titles: ["data", "analyst", "analytics", "machine learning", "ml", "ai", "intelligence"],
  },
  quant: {
    cues: ["finance", "trading", "statistics", "probability", "stochastic", "linear algebra", "differential equations", "calculus", "econometrics", "mathematics", "math", "quantitative", "economics", "investing"],
    titles: ["quant", "quantitative", "trading", "trader", "risk", "actuarial"],
  },
  hardware: {
    cues: ["circuits", "electrical", "verilog", "vhdl", "fpga", "embedded", "arduino", "raspberry pi", "pcb", "electronics", "signal processing", "mechanical", "cad", "solidworks", "physics", "robotics", "soldering", "oscilloscope"],
    titles: ["hardware", "electrical", "embedded", "firmware", "fpga", "asic", "silicon", "test", "manufacturing", "mechanical", "rf", "validation", "robotics", "systems"],
  },
  product: {
    cues: ["product management", "figma", "ux", "user research", "design", "marketing", "business", "photography", "adobe", "photoshop", "lightroom"],
    titles: ["product", "design", "designer", "ux", "ui", "program", "business", "marketing", "creative"],
  },
  lab: {
    cues: ["laboratory", "biology", "chemistry", "biochemistry", "microbiology", "microscope", "pipetting", "wet lab"],
    titles: ["lab", "laboratory", "technician", "biology", "chemistry", "clinical"],
  },
};
const SENIOR = /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|ii|iii|iv)\b/i;

function hasTerm(text, term) {
  const safe = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^a-z0-9+#])" + safe + "(?![a-z0-9+#])", "i").test(text);
}

// Turn resume text into a small profile: matched skills, how strong each track is, and your level.
function profileFromText(text) {
  const t = String(text || "").toLowerCase();
  const skills = new Set();
  const tracks = {};
  for (const [name, { cues }] of Object.entries(TRACKS)) {
    const hits = cues.filter(c => hasTerm(t, c));
    hits.forEach(h => skills.add(h));
    if (hits.length) tracks[name] = hits.length;
  }
  const top = Math.max(1, ...Object.values(tracks));
  for (const k in tracks) tracks[k] = Math.round(tracks[k] / top * 100) / 100;
  return {
    skills: [...skills],
    tracks,
    student: /\b(student|college|university|expected|candidate|freshman|sophomore|junior|undergraduate|associate'?s?)\b/.test(t),
    phd: /\bph\.?d\b/.test(t),
  };
}

// 0–100: how well one job fits the profile.
// 70 points from the strongest field of yours the job belongs to, 15 if one of your skills
// is in the title, 15 if you're a student and it's an internship. Senior and PhD roles lose points.
// When the job's description was read (job.skills), a field only counts if the description backs it up,
// and 20 of the points come from how many of the job's skills you have.
function scoreJob(job, p) {
  const text = `${job.title} ${job.category || ""}`;
  // Words that only repeat the title ("trading" in "Trading Cards") prove nothing, so leave them out.
  const desc = Array.isArray(job.skills) ? job.skills.filter(k => !hasTerm(job.title, k)) : null;
  let field = 0;
  for (const [name, weight] of Object.entries(p.tracks)) {
    const titleFits = TRACKS[name].titles.some(w => hasTerm(text, w));
    const descFits = !desc || TRACKS[name].cues.some(c => desc.includes(c));
    if (titleFits && descFits) field = Math.max(field, weight);
  }
  let s = field * 70;
  if (desc && desc.length) {
    const have = desc.filter(k => p.skills.includes(k)).length;
    s = s * 0.8 + 20 * Math.min(1, have / 4);
  }
  if (p.skills.some(k => k.length > 2 && hasTerm(job.title, k))) s += 15;
  if (p.student && job.type === "internship") s += 15;
  if (SENIOR.test(job.title)) s -= 40;
  if (!p.phd && /\bph\.?d\b/i.test(job.title)) s -= 40;
  return Math.max(0, Math.min(100, Math.round(s)));
}

// Get text out of a PDF (via pdf.js, loaded only when needed) or a plain text file.
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
function loadScript(src) {
  return new Promise((ok, fail) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error("Could not load the PDF reader."));
    document.head.append(s);
  });
}
async function readResume(file) {
  if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
    await loadScript(PDFJS + "pdf.min.js");
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js";
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      text += (await page.getTextContent()).items.map(x => x.str).join(" ") + "\n";
    }
    return text;
  }
  if (/\.(txt|md)$/i.test(file.name) || file.type.startsWith("text/")) return file.text();
  throw new Error("Use a PDF or a .txt file.");
}

if (typeof module !== "undefined") module.exports = { profileFromText, scoreJob, hasTerm, TRACKS };
