// Parses the plain-text question format examiners paste into the bulk importer.
//
//   # Physics
//   1. A ball is thrown with speed 20 m/s ... the range is
//   A) 20 m
//   B) 40 m
//   C) 80 m
//   D) 10 m
//   Answer: B
//   Solution: Maximum range is $u^2/g = 40$ m.
//   Topic: Projectile motion
//
// A "# Subject" line sets the subject for the questions after it. Question
// numbers ("1.", "Q1.", "Q:") are optional. Question and solution text may run
// over several lines. Options are A–E, written "A)", "A.", "(A)" or "A:".

import { OPTION_KEYS, type OptionKey, type Subject } from "@/lib/cbt";

export type ImportedQuestion = {
  subject: Subject; question_text: string; options: string[]; correct_option: OptionKey;
  solution?: string; topic?: string; image_url?: string;
};
export type ImportProblem = { line: number; message: string };

const SUBJECT_ALIASES: Record<string, Subject> = {
  physics: "physics", phy: "physics", chemistry: "chemistry", chem: "chemistry", che: "chemistry",
  maths: "maths", math: "maths", mathematics: "maths", mat: "maths",
};

const SUBJECT_LINE = /^#+\s*(\w+)/;
const OPTION_LINE = /^\(?([A-Ea-e])[).:]\s+(.*)$/;
const ANSWER_LINE = /^(?:answer|ans|key|correct)\s*[:\-]\s*\(?([A-Ea-e])\)?\s*$/i;
const FIELD_LINE = /^(solution|explanation|topic|image)\s*[:\-]\s*(.*)$/i;
const NUMBER_PREFIX = /^(?:Q(?:uestion)?\s*)?\d+\s*[.)]\s*|^Q\s*[:.]\s*/i;

type Draft = { line: number; subject: Subject | null; text: string[]; options: string[]; answer?: string; solution: string[]; topic?: string; image?: string };

export function parseQuestions(source: string, defaultSubject: Subject | null = null): { questions: ImportedQuestion[]; problems: ImportProblem[] } {
  const questions: ImportedQuestion[] = [];
  const problems: ImportProblem[] = [];
  let subject: Subject | null = defaultSubject;
  let draft: Draft | null = null;
  let field: "text" | "option" | "solution" = "text";

  const finish = () => {
    if (!draft) return;
    const d = draft;
    draft = null;
    const text = d.text.join("\n").trim();
    if (!text && !d.options.length && !d.answer) return;
    const fail = (message: string) => problems.push({ line: d.line, message });
    if (!d.subject) return fail("No subject. Add a line such as “# Physics” above this question.");
    if (!text) return fail("The question text is missing.");
    if (d.options.length < 2) return fail(`Found ${d.options.length} option(s); a question needs at least 2 (A, B, …).`);
    if (!d.answer) return fail("No “Answer: X” line.");
    const key = d.answer.toUpperCase() as OptionKey;
    if (OPTION_KEYS.indexOf(key) >= d.options.length) return fail(`Answer ${key} is not one of the ${d.options.length} options.`);
    if (d.image && !/^https:\/\//.test(d.image)) return fail("Image links must start with https://");
    questions.push({
      subject: d.subject, question_text: text, options: d.options.map((o) => o.trim()), correct_option: key,
      ...(d.solution.length ? { solution: d.solution.join("\n").trim() } : {}),
      ...(d.topic ? { topic: d.topic } : {}), ...(d.image ? { image_url: d.image } : {}),
    });
  };

  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const n = i + 1;
    const sub = SUBJECT_LINE.exec(line);
    if (sub) {
      finish();
      const s = SUBJECT_ALIASES[sub[1].toLowerCase()];
      if (s) subject = s; else problems.push({ line: n, message: `Unknown subject “${sub[1]}”. Use Physics, Chemistry or Mathematics.` });
      return;
    }
    if (!line) { if (field === "solution" || (draft && draft.answer)) field = "text"; return; }

    const ans = ANSWER_LINE.exec(line);
    if (ans && draft) { draft.answer = ans[1]; field = "text"; return; }
    const fld = FIELD_LINE.exec(line);
    if (fld && draft) {
      const name = fld[1].toLowerCase();
      if (name === "topic") draft.topic = fld[2].trim();
      else if (name === "image") draft.image = fld[2].trim();
      else { draft.solution.push(fld[2]); field = "solution"; }
      return;
    }
    const opt = OPTION_LINE.exec(line);
    if (opt && draft && draft.text.length && OPTION_KEYS.indexOf(opt[1].toUpperCase() as OptionKey) === draft.options.length) {
      draft.options.push(opt[2]); field = "option"; return;
    }

    // Anything else is question text: it starts a new question once the
    // current one has an answer, or continues the text / option / solution.
    const numbered = NUMBER_PREFIX.test(line);
    if (!draft || (numbered && (draft.options.length || draft.answer)) || (draft.answer && field !== "solution")) {
      finish();
      draft = { line: n, subject, text: [line.replace(NUMBER_PREFIX, "")], options: [], solution: [] };
      field = "text";
      return;
    }
    if (field === "solution") draft.solution.push(line);
    else if (field === "option") draft.options[draft.options.length - 1] += " " + line;
    else draft.text.push(line);
  });
  finish();
  return { questions, problems };
}

export const IMPORT_EXAMPLE = `# Physics
1. A ball is thrown with speed 20 m/s at the angle that gives maximum range. Taking $g = 10$ m/s², the range is
A) 20 m
B) 40 m
C) 80 m
D) 10 m
Answer: B
Solution: Maximum range is at 45°, so $R = u^2/g = 400/10 = 40$ m.
Topic: Projectile motion

# Chemistry
2. The oxidation state of chromium in $\\mathrm{K_2Cr_2O_7}$ is
A) +3
B) +6
C) +4
D) +7
Answer: B
Solution: $2(+1) + 2x + 7(-2) = 0$, so $x = +6$.`;
