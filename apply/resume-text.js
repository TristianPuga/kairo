// Gets plain text from your resume (PDF or .txt) so the local AI can read it.
const fs = require("fs");

async function resumeText(file) {
  if (!file || !fs.existsSync(file)) return "";
  if (/\.pdf$/i.test(file)) {
    // pdf.js prints drawing warnings we don't need (we only read text).
    const log = console.log, warn = console.warn;
    console.log = console.warn = () => {};
    let pdfjs;
    try { pdfjs = require("pdfjs-dist/legacy/build/pdf.js"); } finally { console.log = log; console.warn = warn; }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)) }).promise;
    let text = "";
    for (let i = 1; i <= doc.numPages; i++)
      text += (await (await doc.getPage(i)).getTextContent()).items.map(x => x.str).join(" ") + "\n";
    return text.slice(0, 15000);
  }
  return fs.readFileSync(file, "utf8").slice(0, 15000);
}

module.exports = { resumeText };
