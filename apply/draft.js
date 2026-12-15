// Your local AI drafts answers to open questions ("Why do you want to work here?") from your resume.
// You always read and edit them before pressing Submit.
const { askJson } = require("./ai");

const SYSTEM = `You help a student draft answers to job application questions.
Rules:
- Use only facts in the resume. Never invent jobs, schools, dates, numbers, awards or skills.
- First person, plain and warm, no buzzwords. 60-120 words unless the question asks for less.
- If the resume has nothing relevant, write a short honest answer about interest and willingness to learn.
- For questions about work authorization, sponsorship, visas, demographics, disability, veteran status, salary, criminal history, or anything that needs a legal yes/no, return an empty string.`;

const SCHEMA = {
  type: "object",
  properties: {
    answers: {
      type: "array",
      items: {
        type: "object",
        properties: { index: { type: "integer" }, answer: { type: "string" } },
        required: ["index", "answer"], additionalProperties: false,
      },
    },
  },
  required: ["answers"], additionalProperties: false,
};

async function draftAnswers({ resume, job, questions }) {
  if (!questions.length) return [];
  const prompt = `Job: ${job.title} at ${job.company}

Resume:
"""
${resume || "(no resume text available)"}
"""

Questions:
${questions.map((q, i) => `${i}. ${q}`).join("\n")}

Answer each question by its number.`;
  const { answers } = await askJson({ system: SYSTEM, prompt, schema: SCHEMA });
  const out = questions.map(() => "");
  for (const a of answers) if (a.index >= 0 && a.index < out.length) out[a.index] = a.answer.trim();
  return out;
}

module.exports = { draftAnswers };
