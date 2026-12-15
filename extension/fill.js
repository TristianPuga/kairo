// Runs inside the job page (every frame). Fills what it safely can and outlines what's left.
// Must be self-contained: Chrome copies this one function into the page.
function kairoFill(profile, resume, answers) {
  const norm = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  const NEVER = /gender|race|ethnic|hispanic|veteran|disab|pronoun|sponsor|authori[sz]|visa|salary|compensation|signature|acknowledg|consent|agree|certif|criminal|convict/;
  const full = [profile.firstName, profile.lastName].filter(Boolean).join(" ");
  const RULES = [
    [/linkedin/, profile.linkedin], [/github/, profile.github], [/portfolio|website|personal site/, profile.website],
    [/e-?mail/, profile.email], [/phone|mobile/, profile.phone], [/school|university|college/, profile.school],
    [/current company|employer|\borg\b/, profile.currentCompany], [/\blocation\b|\bcity\b/, profile.location],
    [/first.?name|given name/, profile.firstName], [/last.?name|family name|surname/, profile.lastName],
    [/full.?name|\bname\b/, full],
  ];
  const labelOf = el => {
    const t = [];
    if (el.id) document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach(l => t.push(l.innerText));
    const wrap = el.closest("label"); if (wrap) t.push(wrap.innerText);
    (el.getAttribute("aria-labelledby") || "").split(" ").forEach(i => { const n = i && document.getElementById(i); if (n) t.push(n.innerText); });
    t.push(el.getAttribute("aria-label"), el.placeholder, el.name, el.getAttribute("autocomplete"));
    if (!t.join("").trim()) { const box = el.closest("li, fieldset, div"); if (box) t.push(box.innerText.slice(0, 150)); }
    return norm(t.filter(Boolean).join(" "));
  };
  // Set values the way a person typing would, so React and other frameworks notice.
  const setValue = (el, v) => {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    for (const type of ["input", "change", "blur"]) el.dispatchEvent(new Event(type, { bubbles: true }));
  };
  const outline = (el, color) => { el.style.outline = `3px solid ${color}`; el.style.outlineOffset = "2px"; };

  let filled = 0, resumeDone = false;
  for (const el of document.querySelectorAll("input, textarea, select")) {
    const type = (el.type || "").toLowerCase();
    if (el.disabled || el.readOnly || ["hidden", "checkbox", "radio", "submit", "button", "password"].includes(type)) continue;
    if (type !== "file" && !el.getClientRects().length) continue;
    const label = labelOf(el);
    if (type === "file") {
      if (!resume || resumeDone || el.files.length || /cover/.test(label)) continue;
      try {
        const bytes = Uint8Array.from(atob(resume.data), c => c.charCodeAt(0));
        const dt = new DataTransfer();
        dt.items.add(new File([bytes], resume.name, { type: resume.type || "application/pdf" }));
        el.files = dt.files;
        for (const t of ["input", "change"]) el.dispatchEvent(new Event(t, { bubbles: true }));
        resumeDone = true; filled++;
      } catch { /* this site blocks scripted uploads: leave it for you */ }
      continue;
    }
    if (el.value) continue;   // never overwrite
    const mine = Object.entries(answers || {}).find(([phrase]) => phrase && label.includes(norm(phrase)));
    let value = mine ? mine[1] : null;
    if (value == null && el.tagName !== "SELECT" && el.tagName !== "TEXTAREA" && !NEVER.test(label))
      value = (RULES.find(([re]) => re.test(label)) || [])[1];
    if (!value) continue;
    if (el.tagName === "SELECT") {
      const opt = [...el.options].find(o => norm(o.text).includes(norm(value)));
      if (!opt) continue;
      value = opt.value;
    }
    setValue(el, String(value)); outline(el, "#34c759"); filled++;
  }
  let missing = 0;
  for (const el of document.querySelectorAll("input[required], textarea[required], select[required], [aria-required=true]")) {
    if (["checkbox", "radio", "hidden"].includes(el.type) || el.value || (el.type === "file" && el.files.length)) continue;
    outline(el, "#ffcc00"); missing++;
  }
  const fields = document.querySelectorAll("input:not([type=hidden]), textarea, select").length;
  return { filled, missing, fields, title: document.title };
}
