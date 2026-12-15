// Turns each job source into the same shape:
// { id, title, company, category, locations, type, payMin, payMax, posted, url }

// Hiring systems host many companies, so their address says nothing about the company.
const HIRING_SITES = /greenhouse|lever\.co|ashbyhq|workday|icims|smartrecruiters|jobvite|taleo|oraclecloud|successfactors|bamboohr|recruitee|workable|breezy|jazzhr|paylocity|adp\.com|ultipro|ukg|dayforce|eightfold|phenom|simplify|avature|brassring|gem\.com|rippling|dover\.com|wellfound|linkedin|indeed|applytojob|jibeapply|globalhr|pinpointhq|yello\.co|careerpuck|hibob|hcmportal|paycom|myjobs/;
function companyDomain(url, company = "") {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    const workday = host.match(/^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/);
    if (workday) {
      // Only trust a Workday name that matches the company (nvidia -> NVIDIA, not psu -> Penn State).
      const letters = s => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const first = letters(company.split(/\s+/)[0] || "");
      return workday[1] === first || workday[1] === letters(company) ? workday[1] + ".com" : "";
    }
    if (HIRING_SITES.test(host)) return "";
    const parts = host.split(".");
    return parts.slice(/\.(co|com|org|ac)\.[a-z]{2}$/.test(host) ? -3 : -2).join(".");
  } catch { return ""; }
}

const day = t => t ? new Date(t).toISOString().slice(0, 10) : "";

function jobType(title, hint = "") {
  const t = (title + " " + hint).toLowerCase();
  if (/\bintern(ship)?s?\b|\bco-?op\b/.test(t)) return "internship";
  if (/part[\s_-]?time/.test(t)) return "part-time";
  return "full-time";
}

const PER_HOUR = { hour: 1, week: 40, month: 2080 / 12, year: 2080 };
function hourly(amount, interval) {
  const key = Object.keys(PER_HOUR).find(k => String(interval).toLowerCase().includes(k));
  return key && amount > 0 ? Math.round(amount / PER_HOUR[key] * 100) / 100 : null;
}

// Look for "$25 - $30 per hour" or "$28/hr" inside a description.
function payFromText(text = "") {
  const m = text.match(/\$\s?(\d{2,3}(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*\$?\s?(\d{2,3}(?:\.\d+)?))?\s*(?:USD\s*)?(?:\/|per |an )\s*(?:hour|hr)\b/i);
  return m ? { payMin: Number(m[1]), payMax: Number(m[2] || m[1]) } : { payMin: null, payMax: null };
}

// "Applications close January 15, 2027" -> "2027-01-15". Only dates near a deadline phrase count.
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const DEADLINE = new RegExp(
  "(?:\\bdeadline(?![-\\w])(?: to apply)?|apply by|apply before|applications? (?:will )?(?:close|are due|due|must be (?:received|submitted) by)|closing date|close[sd]? on|accepting applications (?:until|through)|submit (?:your )?applications? by|posting (?:will )?(?:close|end)s?)[^.]{0,40}?" +
  "(" + MONTH + " \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{1,2}(?:st|nd|rd|th)? " + MONTH + "(?:,? \\d{4})?|\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\d{4}-\\d{2}-\\d{2})", "i");
function deadlineFromText(text = "", now = Date.now()) {
  const m = String(text).match(DEADLINE);
  if (!m) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(m[1])) return m[1];
  const raw = m[1].replace(/(\d)(st|nd|rd|th)/i, "$1").replace(/\.(?=\s)/, "");
  const hasYear = /\d{4}|\/\d{2}$/.test(raw);
  let t = Date.parse(hasYear ? raw : `${raw} ${new Date(now).getFullYear()}`);
  if (Number.isNaN(t)) return "";
  if (!hasYear && t < now - 30 * 864e5) t = Date.parse(`${raw} ${new Date(now).getFullYear() + 1}`);
  if (t < now - 864e5 * 365 || t > now + 864e5 * 400) return "";
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const stripHtml = s => String(s || "")
  .replace(/&amp;lt;/g, "<").replace(/&amp;gt;/g, ">")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]*>/g, " ")
  .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&mdash;|&ndash;/g, "-");

function fromSimplify(list, type) {
  return list.filter(j => j.active && j.is_visible).map(j => ({
    id: "simplify-" + j.id, title: j.title, company: j.company_name, category: j.category || "",
    locations: j.locations || [], type, payMin: null, payMax: null,
    posted: day(j.date_posted * 1000), url: j.url, domain: companyDomain(j.url, j.company_name),
  }));
}

function fromGreenhouse(data, company) {
  return data.jobs.map(j => ({
    id: `greenhouse-${company}-${j.id}`, title: j.title, company, category: "",
    locations: j.location?.name ? [j.location.name] : [], type: jobType(j.title),
    ...payFromText(stripHtml(j.content)), posted: day(j.first_published || j.updated_at), url: j.absolute_url,
    _text: stripHtml(j.content),
    deadline: deadlineFromText(stripHtml(j.content)),
  }));
}

function fromLever(list, company) {
  return list.map(j => {
    const r = j.salaryRange;
    const text = `${j.descriptionPlain || ""} ${(j.lists || []).map(l => `${l.text} ${stripHtml(l.content)}`).join(" ")} ${j.additionalPlain || ""}`;
    const pay = r && r.currency === "USD"
      ? { payMin: hourly(r.min, r.interval), payMax: hourly(r.max, r.interval) }
      : payFromText(`${j.descriptionPlain} ${j.additionalPlain}`);
    return {
      id: `lever-${company}-${j.id}`, title: j.text, company, category: j.categories?.team || "",
      locations: [j.categories?.location].filter(Boolean), type: jobType(j.text, j.categories?.commitment),
      ...pay, posted: day(j.createdAt), url: j.hostedUrl,
      _text: text, deadline: deadlineFromText(text),
    };
  });
}

function fromAshby(data, company) {
  return data.jobs.map(j => {
    const c = j.compensation?.summaryComponents?.find(x => x.compensationType === "Salary" && x.currencyCode === "USD");
    const pay = c ? { payMin: hourly(c.minValue, c.interval), payMax: hourly(c.maxValue, c.interval) } : payFromText(j.descriptionPlain);
    return {
      id: `ashby-${company}-${j.id || j.jobUrl}`, title: j.title, company, category: j.department || "",
      locations: [j.location, j.isRemote ? "Remote" : null].filter(Boolean), type: jobType(j.title, j.employmentType),
      ...pay, posted: day(j.publishedAt), url: j.jobUrl,
      _text: j.descriptionPlain || "",
      deadline: (j.applicationDeadline || "").slice(0, 10) || deadlineFromText(j.descriptionPlain),
    };
  });
}

// USAJOBS (federal jobs): these have a real closing date.
function fromUsajobs(data) {
  return (data.SearchResult?.SearchResultItems || []).map(({ MatchedObjectDescriptor: d }) => {
    const pay = (d.PositionRemuneration || [])[0] || {};
    const per = { PH: "hour", PA: "year", PW: "week", PM: "month" }[pay.RateIntervalCode] || "year";
    const sched = (d.PositionSchedule || []).map(s => s.Name).join(" ");
    const title = d.PositionTitle || "";
    return {
      id: "usajobs-" + (d.PositionID || d.PositionURI), title, company: d.OrganizationName || d.DepartmentName || "U.S. Government",
      category: "Government", locations: (d.PositionLocationDisplay ? [d.PositionLocationDisplay] : []),
      type: /student|intern|pathways/i.test(title) ? "internship" : jobType(title, sched),
      payMin: hourly(Number(pay.MinimumRange), per), payMax: hourly(Number(pay.MaximumRange), per),
      posted: day(d.PublicationStartDate), url: d.PositionURI, domain: "usajobs.gov", math: true,
      deadline: String(d.ApplicationCloseDate || "").slice(0, 10),
    };
  });
}

module.exports = { fromUsajobs, deadlineFromText, stripHtml, companyDomain, jobType, hourly, payFromText, fromSimplify, fromGreenhouse, fromLever, fromAshby };
