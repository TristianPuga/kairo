// The matching rules. Used by the website and by the tests.
function words(text) {
  return String(text || "").toLowerCase().split(",").map(w => w.trim()).filter(Boolean);
}

// True if any search word starts a word in the text ("intern" matches "Internship", "ml" does not match "html").
function hasAny(text, list) {
  return list.some(w => {
    const safe = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9])" + safe, "i").test(text);
  });
}

// Which field a job belongs to, from its title, its listing's category, and where it came from.
const FIELDS = [
  ["math", /quant(?!um)|actuar|statistic|mathemat|operations research|cryptograph|econometric|probabilit|trader|trading|risk analy/],
  ["data", /data|machine learning|\bml\b|\bai\b|analytics|scientist/],
  ["software", /software|developer|engineer.*(web|backend|frontend|platform|cloud)|swe|full.?stack|devops|mobile/],
  ["hardware", /hardware|electrical|embedded|firmware|fpga|asic|mechanical|manufactur|rf\b|silicon/],
  ["product", /product|design|ux|ui\b/],
];
function fieldOf(job) {
  const t = `${job.title} ${job.category || ""}`.toLowerCase();
  if (job.math || /\bquant\b/i.test(job.category || "")) return "math";
  return (FIELDS.find(([, re]) => re.test(t)) || ["other"])[0];
}

function matches(job, s) {
  if (s.field && s.field !== "all" && fieldOf(job) !== s.field) return false;
  const text = [job.title, job.company, job.category].join(" ");
  const wanted = words(s.keywords);
  if (wanted.length && !hasAny(text, wanted)) return false;
  if (hasAny(job.title, words(s.exclude))) return false;
  const places = words(s.locations);
  if (places.length && !hasAny((job.locations || []).join(" | "), places)) return false;
  if (s.types.length && !s.types.includes(job.type)) return false;
  if (job.payMax == null) return !(s.minPay > 0 && s.hideUnknownPay);
  return !(s.minPay > 0 && job.payMax < s.minPay);
}

if (typeof module !== "undefined") module.exports = { matches, words, hasAny, fieldOf };
