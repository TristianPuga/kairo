// The flow chart (Sankey diagram) on the Tracked tab, drawn as SVG with no library.

// How far a job got: 1 applied, 2 interview, 3 offer. Kept even if it is later rejected.
const RANK = { applied: 1, interview: 2, offer: 3 };
function reachedOf(e) {
  if (e.status === "saved") return 0;
  return Math.max(1, e.reached || 0, RANK[e.status] || 0);
}

// Count jobs on each path. Returns links as [from, to, count].
function flowLinks(entries) {
  const c = { interviews: 0, noReply: 0, ghosted: 0, rejected: 0, offers: 0, interviewing: 0, rejectedLate: 0 };
  let applied = 0;
  for (const e of entries) {
    const r = reachedOf(e);
    if (!r) continue;
    applied++;
    if (r >= 2) {
      c.interviews++;
      if (r >= 3) c.offers++;
      else if (e.status === "rejected") c.rejectedLate++;
      else c.interviewing++;
    } else if (e.status === "rejected") c.rejected++;
    else if (e.status === "ghosted") c.ghosted++;
    else c.noReply++;
  }
  const links = [
    ["applied", "interviews", c.interviews], ["applied", "noReply", c.noReply], ["applied", "ghosted", c.ghosted], ["applied", "rejected", c.rejected],
    ["interviews", "offers", c.offers], ["interviews", "interviewing", c.interviewing], ["interviews", "rejectedLate", c.rejectedLate],
  ].filter(l => l[2] > 0);
  return { applied, links };
}

const NODES = {
  applied: ["Applied", 0, "applied"],
  interviews: ["Interviews", 1, "interview"], noReply: ["Waiting", 1, "quiet"], ghosted: ["Ghosted", 1, "ghost"], rejected: ["Rejected", 1, "rejected"],
  offers: ["Offers", 2, "offer"], interviewing: ["Interviewing", 2, "pending"], rejectedLate: ["Rejected", 2, "rejected"],
};

function drawSankey(host, links, pal) {
  const NS = "http://www.w3.org/2000/svg";
  const make = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.append(n);
    return n;
  };

  // Sizes in screen pixels, so text stays readable on a phone.
  const W = Math.max(320, Math.min(host.clientWidth || 720, 900));
  const NW = 10, GAP = 26, PAD = 16, TALL = W < 500 ? 240 : 300;
  const xs = [Math.min(110, W * .2), 0, W - Math.min(150, W * .3) - NW];
  xs[1] = (xs[0] + xs[2]) / 2 + 20;

  const value = {};
  for (const [s, t, v] of links) { value[t] = (value[t] || 0) + v; if (s === "applied") value.applied = (value.applied || 0) + v; }
  const ids = Object.keys(NODES).filter(id => value[id]);
  const inCol = c => ids.filter(id => NODES[id][1] === c);
  const k = (TALL - GAP * (inCol(1).length - 1)) / value.applied;
  const h = id => Math.max(3, value[id] * k);

  const y = {};
  y.applied = PAD + (TALL - h("applied")) / 2;
  let at = PAD;
  for (const id of inCol(1)) { y[id] = at; at += h(id) + GAP; }
  const col2 = inCol(2);
  if (col2.length) {
    const span = col2.reduce((s, id) => s + h(id), 0) + GAP * (col2.length - 1);
    at = Math.max(PAD, y.interviews + h("interviews") / 2 - span / 2);
    for (const id of col2) { y[id] = at; at += h(id) + GAP; }
  }
  const H = Math.max(...ids.map(id => y[id] + h(id))) + PAD + 8;
  const x = id => xs[NODES[id][1]];

  const svg = make("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": links.map(([s, t, v]) => `${v} ${NODES[s][0]} to ${NODES[t][0]}`).join(", "),
    "font-family": "-apple-system, BlinkMacSystemFont, Inter, 'Helvetica Neue', sans-serif" });
  make("rect", { width: W, height: H, fill: pal.bg }, svg);

  // Bands first, so nodes and labels sit on top.
  const outAt = {}, inAt = {};
  for (const [s, t, v] of links) {
    const band = v * k;
    const sy = y[s] + (outAt[s] || 0), ty = y[t] + (inAt[t] || 0);
    outAt[s] = (outAt[s] || 0) + band; inAt[t] = (inAt[t] || 0) + band;
    const x0 = x(s) + NW, x1 = x(t), mid = (x0 + x1) / 2;
    make("path", { fill: pal[NODES[t][2]], "fill-opacity": .32,
      d: `M${x0},${sy}C${mid},${sy} ${mid},${ty} ${x1},${ty}L${x1},${ty + band}C${mid},${ty + band} ${mid},${sy + band} ${x0},${sy + band}Z` }, svg);
  }

  const labels = [];
  for (const id of ids) {
    const [name, col, color] = NODES[id];
    make("rect", { x: x(id), y: y[id], width: NW, height: h(id), rx: 2, fill: pal[color] }, svg);
    const right = col === 2, cy = y[id] + h(id) / 2;
    const g = make("g", {}, svg);
    const tx = right ? x(id) + NW + 10 : x(id) - 10, anchor = right ? "start" : "end";
    make("text", { x: tx, y: cy - 2, "text-anchor": anchor, "font-size": W < 500 ? 20 : 24, "font-weight": 600, fill: pal.text }, g).textContent = value[id];
    make("text", { x: tx, y: cy + 16, "text-anchor": anchor, "font-size": 13, fill: pal.sub }, g).textContent = name;
    if (col === 1) labels.push(g);
  }
  host.replaceChildren(svg);
  // Middle labels sit on the bands, so give them a soft backing (needs the svg on screen to measure).
  for (const g of labels) {
    const b = g.getBBox();
    g.prepend(make("rect", { x: b.x - 6, y: b.y - 3, width: b.width + 12, height: b.height + 6, rx: 6, fill: pal.bg, "fill-opacity": .72 }));
  }
  return svg;
}

// Turn the chart into a PNG file (works on the real site; preview viewers block downloads).
function saveSankey(svg) {
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = svg.width.baseVal.value * 2; c.height = svg.height.baseVal.value * 2;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    c.toBlob(b => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = "my-job-search.png"; a.click();
    });
  };
  img.src = url;
}

if (typeof module !== "undefined") module.exports = { flowLinks, reachedOf };
