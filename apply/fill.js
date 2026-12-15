// Runs inside the job page. Finds fields it knows how to fill and marks each with data-ff.
// It never fills demographic, legal, pay or sign-off questions. Those stay for you.
function planFill({ profile, answers }) {
  const norm = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  const NEVER = /gender|race|ethnic|hispanic|veteran|disab|pronoun|sponsor|authori[sz]|visa|salary|compensation|signature|acknowledg|consent|agree|certif|criminal|convict/;
  const RULES = [
    [/linkedin/, profile.linkedin],
    [/github/, profile.github],
    [/portfolio|website|personal site/, profile.website],
    [/e-?mail/, profile.email],
    [/phone|mobile/, profile.phone],
    [/school|university|college/, profile.school],
    [/current company|employer|\borg\b/, profile.currentCompany],
    [/\blocation\b|\bcity\b/, profile.location],
    [/first.?name|given name/, profile.firstName],
    [/last.?name|family name|surname/, profile.lastName],
    [/full.?name|\bname\b/, `${profile.firstName} ${profile.lastName}`],
  ];

  const labelOf = el => {
    const t = [];
    if (el.id) document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach(l => t.push(l.innerText));
    const wrap = el.closest("label"); if (wrap) t.push(wrap.innerText);
    (el.getAttribute("aria-labelledby") || "").split(" ").forEach(i => { const n = i && document.getElementById(i); if (n) t.push(n.innerText); });
    t.push(el.getAttribute("aria-label"), el.placeholder, el.name);
    if (!t.join("").trim()) { const box = el.closest("li, fieldset, div"); if (box) t.push(box.innerText.slice(0, 150)); }
    return norm(t.filter(Boolean).join(" "));
  };
  // The question as the page shows it (original case, no internal field names), for the AI.
  const questionOf = el => {
    const t = [];
    if (el.id) document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach(l => t.push(l.innerText));
    const wrap = el.closest("label"); if (wrap) t.push(wrap.innerText);
    (el.getAttribute("aria-labelledby") || "").split(" ").forEach(i => { const n = i && document.getElementById(i); if (n) t.push(n.innerText); });
    t.push(el.getAttribute("aria-label"), el.placeholder);
    let q = t.filter(Boolean).map(s => s.trim()).find(Boolean) || "";
    if (!q) { const box = el.closest("li, fieldset, div"); q = box ? box.innerText.trim() : ""; }
    return q.replace(/\s+/g, " ").slice(0, 300);
  };
  const visible = el => el.getClientRects().length > 0 || el.type === "file";

  const plan = [];
  let n = 0;
  for (const el of document.querySelectorAll("input, textarea, select")) {
    if (!visible(el) || el.disabled || el.readOnly) continue;
    const type = (el.type || "").toLowerCase();
    if (["hidden", "checkbox", "radio", "submit", "button", "password"].includes(type)) continue;
    const label = labelOf(el);
    const key = "ff" + n++;

    if (type === "file") {
      if (/resume|cv\b/.test(label) || (!/cover/.test(label) && !plan.some(p => p.kind === "file")))
        { el.dataset.ff = key; plan.push({ key, kind: "file", label }); }
      continue;
    }
    if (el.value) continue;   // never overwrite

    // Your own answers come first, matched by a phrase in the question.
    const mine = Object.entries(answers || {}).find(([phrase]) => label.includes(norm(phrase)));
    let value = mine ? mine[1] : null;
    if (value == null && el.tagName !== "SELECT" && el.tagName !== "TEXTAREA" && !NEVER.test(label))
      value = (RULES.find(([re]) => re.test(label)) || [])[1];
    // Open questions (essay boxes, or any box whose label asks something) can be drafted by the local AI.
    if (!value && !mine && !NEVER.test(label) && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && label.includes("?")))) {
      el.dataset.ff = key;
      plan.push({ key, kind: "ask", label: label.slice(0, 300), question: questionOf(el) || label.slice(0, 300) });
      continue;
    }
    if (!value) continue;

    if (el.tagName === "SELECT") {
      const opt = [...el.options].find(o => norm(o.text).includes(norm(value)));
      if (!opt) continue;
      value = opt.value;
    }
    el.dataset.ff = key;
    plan.push({ key, kind: el.tagName === "SELECT" ? "select" : "fill", value: String(value), label });
  }
  return plan;
}

// Yellow outline on required fields that are still empty, so you can see what is left.
function markMissing() {
  let left = 0;
  for (const el of document.querySelectorAll("input[required], textarea[required], select[required], [aria-required=true]")) {
    if (["checkbox", "radio", "hidden"].includes(el.type) || el.value) continue;
    el.style.outline = "3px solid #ffcc00"; el.style.outlineOffset = "2px"; left++;
  }
  return left;
}

// Light blue background on answers the AI drafted, so you know to read them.
function markDrafted(keys) {
  for (const k of keys) {
    const el = document.querySelector(`[data-ff="${k}"]`);
    if (el) { el.style.background = "#e8f1ff"; el.style.outline = "3px solid #0a84ff"; el.style.outlineOffset = "2px"; }
  }
}

module.exports = { planFill, markMissing, markDrafted };
