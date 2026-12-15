// Fills the given tab in every frame, using the info saved in the popup.
importScripts("fill.js");

async function fillTab(tabId) {
  const { profile = {}, resume = null, answers = {} } = await chrome.storage.local.get(["profile", "resume", "answers"]);
  const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: kairoFill, args: [profile, resume, answers] });
  return results.reduce((t, r) => r.result ? { filled: t.filled + r.result.filled, missing: t.missing + r.result.missing, fields: t.fields + r.result.fields, title: t.title || r.result.title } : t,
    { filled: 0, missing: 0, fields: 0, title: "" });
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type !== "fill") return;
  fillTab(msg.tabId).then(r => reply({ ok: true, ...r }), e => reply({ ok: false, error: e.message }));
  return true;   // answer comes later
});
