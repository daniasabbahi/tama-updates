#!/usr/bin/env node
/* TAMA add-on for AI assistants (MCP). One file, no libraries: Claude Desktop runs it with its own Node.js.

   It reads ONLY tama_for_ai.json, the course summary TAMA keeps in your TAMA folder (beside app_data_TRIAL.json).
   That summary holds course-level information only (no student names, IDs or individual marks), and this add-on
   only reads it. It never changes your TAMA data: suggestions (CLOs, SLOs, questions, recommendations) go as small files into
   <TAMA folder>/from_claude/, and TAMA asks the user to Add or Skip each one. It sends nothing anywhere by itself.

   Claude Desktop runs `node tama.js --folder <your TAMA folder>` (the TAMA.mcpb extension does this for you).
   Other AI apps on the same computer (Claude Code, Cursor) can run the same command: see Settings > Use AI with TAMA > Other AI apps.
*/
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");

const VERSION = "1.1.0";
const AI_FILE = "tama_for_ai.json";

/* ------------------------------------------------------------------ finding and reading the summary file */
function argValue(args, name) {
  const i = args.indexOf(name);
  if (i >= 0 && args[i + 1]) { const v = args[i + 1]; args.splice(i, 2); return v; }
  return null;
}
function expand(p) { return p && p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p; }

let FOLDER = null;   // set from --folder or TAMA_FOLDER
function filePath() {
  const f = expand(FOLDER || process.env.TAMA_FOLDER || "");
  if (!f) return null;
  if (f.toLowerCase().endsWith(".json")) return f;
  return path.join(f, AI_FILE);
}
class TamaError extends Error {}
function load() {
  const p = filePath();
  if (!p) throw new TamaError("No TAMA folder is set. Choose the folder where TAMA keeps your data (the one with app_data_TRIAL.json).");
  if (!fs.existsSync(p)) throw new TamaError(`TAMA's course summary was not found at ${p}. Open TAMA in Chrome or Edge, make sure it keeps a copy in this folder (Your data > Folder copy), and change anything once so TAMA writes the summary.`);
  let d;
  try { d = JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { throw new TamaError(`${p} could not be read. Open TAMA again so it rewrites it.`); }
  if (!d || !Array.isArray(d.courses)) throw new TamaError(`${p} is not a TAMA course summary.`);
  return d;
}

/* ------------------------------------------------------------------ helpers */
const norm = (v) => String(v || "").replace(/[​-‍﻿]/g, "").toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, "");
const words = (v) => String(v || "").toLowerCase().replace(/[​-‍﻿]/g, "").split(/[^a-z0-9؀-ۿ]+/).filter(Boolean);
const TERM_ORDER = (t) => { const x = String(t || "").toLowerCase(); return /summer|3|third/.test(x) ? 3 : /2|second|spring/.test(x) ? 2 : 1; };
const newest = (a, b) => (parseInt(String(b.details.year || "0"), 10) - parseInt(String(a.details.year || "0"), 10)) || (TERM_ORDER(b.details.term) - TERM_ORDER(a.details.term));
function age(d) {
  const t = Date.parse(d.made_at || ""); if (isNaN(t)) return "";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? "just now" : m < 120 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
}

/** All offerings that match what the person typed, e.g. "PHEP 611", "phep611 2025", "Epidemiology". */
function findCourses(d, text) {
  const q = norm(text);
  if (!q) return [];
  let hit = d.courses.filter((c) => norm(c.code) && (q.includes(norm(c.code)) || norm(c.code).includes(q)));
  if (!hit.length) hit = d.courses.filter((c) => norm(c.label).includes(q) || norm((c.details || {}).course_name).includes(q));
  if (!hit.length) { const w = words(text); hit = d.courses.filter((c) => w.length && w.every((x) => words(c.label).includes(x))); }
  if (hit.length > 1) {   // narrow by term / year words if the person gave them
    const extra = words(text).filter((x) => !norm(hit[0].code).includes(x));
    const narrower = hit.filter((c) => extra.length && extra.every((x) => words(c.label).some((y) => y.includes(x))));
    if (narrower.length) hit = narrower;
  }
  return hit.slice().sort(newest);
}
function oneCourse(d, text) {
  const hit = findCourses(d, text);
  if (!hit.length) throw new TamaError(`No course matches “${text}”. Courses in TAMA: ${d.courses.map((c) => c.label).join("; ") || "none"}.`);
  const others = hit.slice(1).map((c) => c.label);
  return { c: hit[0], note: others.length ? `Showing the newest offering. Other offerings: ${others.join("; ")}. Add the term or year to choose another.` : "" };
}

/* ------------------------------------------------------------------ what the tools return (plain objects) */
function listCourses(d) {
  return {
    summary_made: d.made_at, summary_age: age(d),
    courses: d.courses.map((c) => ({ course: c.label, code: c.code, clos: (c.clos || []).length, slos: (c.slos || []).length,
      exams: (c.exams || []).map((e) => e.name), clos_below_target: (c.clo_results || []).filter((r) => r.below_target === true).length,
      clos_measured: (c.clo_results || []).filter((r) => r.actual_pct !== null && r.actual_pct !== undefined).length })),
  };
}
function getCourse(d, text) {
  const { c, note } = oneCourse(d, text);
  const out = Object.assign({}, c);
  delete out.questions; delete out.key;
  out.questions_count = (c.questions || []).length;
  if (note) out.note = note;
  return out;
}
function cloResults(d, text, onlyBelow) {
  const list = text ? findCourses(d, text) : d.courses;
  if (text && !list.length) throw new TamaError(`No course matches “${text}”.`);
  return {
    summary_made: d.made_at,
    note: "actual_pct is the CLO's actual level from TAMA (CLO achievement page / Course Report). below_target is true when it is under the target.",
    courses: list.map((c) => ({ course: c.label,
      clos: (c.clo_results || []).filter((r) => !onlyBelow || r.below_target === true) })).filter((x) => !onlyBelow || x.clos.length),
  };
}
function getQuestions(d, text, exam, outcome) {
  const { c, note } = oneCourse(d, text);
  let q = c.questions || [];
  if (exam) { const e = norm(exam); q = q.filter((x) => norm(x.exam).includes(e)); }
  if (outcome) { const o = String(outcome).trim().toLowerCase(); q = q.filter((x) => [x.clos, x.slos].some((v) => String(v || "").toLowerCase().split(/[,;\s]+/).includes(o))); }
  return { course: c.label, exams: c.exams || [], count: q.length, questions: q, note: [note, c.questions_note].filter(Boolean).join(" ") || undefined };
}
function search(d, text) {
  const w = words(text); if (!w.length) throw new TamaError("Type what to look for.");
  const has = (t) => { const tw = String(t || "").toLowerCase(); return w.every((x) => tw.includes(x)); };
  const out = [];
  d.courses.forEach((c) => {
    (c.clos || []).forEach((r) => { if (has(`${r.id} ${r.text}`)) out.push({ course: c.label, kind: "CLO", id: r.id, text: r.text }); });
    (c.slos || []).forEach((r) => { if (has(`${r.id} ${r.text} ${r.topic}`)) out.push({ course: c.label, kind: "SLO", id: r.id, text: r.text }); });
    (c.plos || []).forEach((r) => { if (has(`${r.id} ${r.text}`)) out.push({ course: c.label, kind: "PLO", id: r.id, text: r.text }); });
    (c.questions || []).forEach((r) => { if (has(`${r.text} ${r.topic}`)) out.push({ course: c.label, kind: "Question", exam: r.exam, id: r.id, text: r.text }); });
  });
  return { looked_for: text, found: out.length, results: out.slice(0, 100) };
}

/* ------------------------------------------------------------------ suggestions TAMA will show for the user to add or skip
   The extension never changes the TAMA data. It writes one small file per call into <TAMA folder>/from_claude/, and TAMA
   (open in the browser with the folder copy on) shows "Claude sent N suggestions · Review" with Add / Skip for each. */
const MAX_ITEMS = 30;
const str = (v, n) => String(v === undefined || v === null ? "" : v).trim().slice(0, n || 2000);
function folderOf() { const f = filePath(); return f ? path.dirname(f) : null; }
function send(d, courseText, kind, list, extra) {
  const { c, note } = oneCourse(d, courseText);
  if (!Array.isArray(list) || !list.length) throw new TamaError("Nothing to send.");
  if (list.length > MAX_ITEMS) throw new TamaError(`Send at most ${MAX_ITEMS} at a time.`);
  const dir = path.join(folderOf(), "from_claude");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15), rnd = Math.random().toString(36).slice(2, 8);
  const items = list.map((data, i) => ({ id: `${stamp}-${rnd}-${i}`, kind, course: c.key, course_label: c.label, data: Object.assign({}, extra || {}, data) }));
  const file = path.join(dir, `${stamp}-${rnd}.json`), tmp = file + ".part";
  fs.writeFileSync(tmp, JSON.stringify({ from: "Claude desktop app", made_at: new Date().toISOString(), items }, null, 1));
  fs.renameSync(tmp, file);   // TAMA only reads finished .json files
  return { sent: items.length, course: c.label, note: [note, `Not in TAMA yet: the user opens TAMA (Chrome or Edge, folder copy on) and clicks "Claude sent ${items.length} suggestion${items.length === 1 ? "" : "s"} · Review" to add or skip each one.`].filter(Boolean).join(" ") };
}
const clean = {
  clo: (x) => ({ text: str(x.text, 600), domain: str(x.domain, 3).toUpperCase(), plos: Array.isArray(x.plos) ? x.plos.map((p) => str(p, 30)).slice(0, 3) : [], target_pct: x.target_pct, threshold_pct: x.threshold_pct }),
  slo: (x) => ({ text: str(x.text, 600), domain: str(x.domain, 10), clo: str(x.clo, 30), topic: str(x.topic, 200), week: str(x.week, 60) }),
  question: (x) => ({ type: str(x.type, 20) || "MCQ", stem: str(x.stem, 3000), options: Array.isArray(x.options) ? x.options.map((o) => str(o, 500)).slice(0, 6) : undefined,
    answer: str(x.answer, 300), pairs: Array.isArray(x.pairs) ? x.pairs.slice(0, 8).map((p) => (Array.isArray(p) ? [str(p[0], 300), str(p[1], 300)] : ["", ""])) : undefined,
    model_answer: str(x.model_answer, 3000), marks: x.marks, slo: str(x.slo, 30), topic: str(x.topic, 200), level: str(x.level, 20) }),
};

/* ------------------------------------------------------------------ the AI-assistant plug (MCP over stdio) */
const TOOLS = [
  { name: "tama_list_courses", title: "List my TAMA courses",
    description: "List the courses in the user's TAMA (course quality / assessment tool for university courses) with counts of CLOs, SLOs, exams and how many CLOs are below target. Call this first to see which courses exist.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, run: (d) => listCourses(d) },
  { name: "tama_get_course", title: "Get one TAMA course",
    description: "Get one course from TAMA: course details, PLOs, CLOs (with targets and thresholds), SLOs (with linked CLO, week, assessment methods), exams, CLO results, item analysis summaries and a plain-text summary of grades and the course report. Course-level information only; no student names or IDs.",
    inputSchema: { type: "object", properties: { course: { type: "string", description: "Course code, optionally with term or year, e.g. 'PHEP 611' or 'PHEP 611 2025'" } }, required: ["course"], additionalProperties: false },
    run: (d, a) => getCourse(d, a.course) },
  { name: "tama_clo_results", title: "CLO results (target vs actual)",
    description: "CLO achievement from TAMA: each CLO's target %, actual level % and whether it is below target. Leave 'course' empty for all courses. Set only_below_target to list just the CLOs that missed their target.",
    inputSchema: { type: "object", properties: { course: { type: "string", description: "Course code (optional)" }, only_below_target: { type: "boolean" } }, additionalProperties: false },
    run: (d, a) => cloResults(d, a.course, !!a.only_below_target) },
  { name: "tama_get_questions", title: "Exam questions",
    description: "Questions saved in TAMA's Exam builder for a course: exam name, question text, type, marks, options, correct answer, linked CLOs/SLOs, topic and cognitive level. Filter by exam name and/or a CLO or SLO id.",
    inputSchema: { type: "object", properties: { course: { type: "string" }, exam: { type: "string", description: "Exam name, e.g. 'Midterm' (optional)" }, outcome: { type: "string", description: "A CLO or SLO id, e.g. 'CLO2' or '1.2' (optional)" } }, required: ["course"], additionalProperties: false },
    run: (d, a) => getQuestions(d, a.course, a.exam, a.outcome) },
  { name: "tama_search", title: "Search TAMA",
    description: "Search all TAMA courses for words in PLOs, CLOs, SLOs and exam questions.",
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
    run: (d, a) => search(d, a.text) },
  { name: "tama_suggest_clos", title: "Suggest new CLOs", write: true,
    description: "Send new course learning outcomes (CLOs) to TAMA as suggestions. They are NOT added until the user clicks Add in TAMA. Domain is K (knowledge), S (skills) or V (values). Read the course first (tama_get_course) to avoid repeating CLOs and to use its PLO ids. Never include student names or IDs.",
    inputSchema: { type: "object", properties: { course: { type: "string" }, clos: { type: "array", maxItems: MAX_ITEMS, items: { type: "object", properties: {
      text: { type: "string", description: "The CLO statement, starting with a measurable verb" }, domain: { type: "string", enum: ["K", "S", "V"] },
      plos: { type: "array", items: { type: "string" }, description: "Up to 3 PLO ids of the course" }, target_pct: { type: "number" }, threshold_pct: { type: "number" } }, required: ["text", "domain"] } } }, required: ["course", "clos"], additionalProperties: false },
    run: (d, a) => send(d, a.course, "clo", (a.clos || []).map(clean.clo)) },
  { name: "tama_suggest_slos", title: "Suggest new SLOs", write: true,
    description: "Send new student learning outcomes (SLOs) to TAMA as suggestions, each for a lecture and linked to one CLO id of the course. They are NOT added until the user clicks Add in TAMA. Domain: K, S:Cog., S:IT-N, S:Psych or V. Never include student names or IDs.",
    inputSchema: { type: "object", properties: { course: { type: "string" }, slos: { type: "array", maxItems: MAX_ITEMS, items: { type: "object", properties: {
      text: { type: "string" }, domain: { type: "string", enum: ["K", "S:Cog.", "S:IT-N", "S:Psych", "V"] }, clo: { type: "string", description: "The CLO id it belongs to" },
      topic: { type: "string", description: "Lecture / module title" }, week: { type: "string", description: "e.g. Week 3 (optional)" } }, required: ["text", "domain", "clo", "topic"] } } }, required: ["course", "slos"], additionalProperties: false },
    run: (d, a) => send(d, a.course, "slo", (a.slos || []).map(clean.slo)) },
  { name: "tama_suggest_questions", title: "Suggest exam questions", write: true,
    description: "Send exam questions to TAMA's Exam builder as suggestions for one exam. They are NOT added until the user clicks Add in TAMA. Types: MCQ (stem, options, answer letter), True / False (answer True/False), Fill in the blank (stem with ___, answer), Matching (pairs), Short Essay / Long Essay (model_answer). Link each to ONE SLO id. Never include student names or IDs.",
    inputSchema: { type: "object", properties: { course: { type: "string" }, exam: { type: "string", description: "Exam name as in TAMA, e.g. 'Midterm exam'" }, questions: { type: "array", maxItems: MAX_ITEMS, items: { type: "object", properties: {
      type: { type: "string", enum: ["MCQ", "True / False", "Fill in the blank", "Matching", "Short Essay", "Long Essay"] }, stem: { type: "string" },
      options: { type: "array", items: { type: "string" } }, answer: { type: "string" }, pairs: { type: "array", items: { type: "array", items: { type: "string" } } },
      model_answer: { type: "string" }, marks: { type: "number" }, slo: { type: "string" }, topic: { type: "string" },
      level: { type: "string", enum: ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"] } }, required: ["type", "stem"] } } }, required: ["course", "exam", "questions"], additionalProperties: false },
    run: (d, a) => { if (!str(a.exam)) throw new TamaError("Give the exam name."); return send(d, a.course, "question", (a.questions || []).map(clean.question), { exam: str(a.exam, 200) }); } },
  { name: "tama_suggest_recommendations", title: "Suggest Course Report recommendations", write: true,
    description: "Send recommendations text for the Course Report (CLO achievement page, section B2) to TAMA as a suggestion. The user chooses in TAMA to add it to the end of their text, replace it, or skip. Base it on tama_get_course. Never include student names or IDs.",
    inputSchema: { type: "object", properties: { course: { type: "string" }, text: { type: "string" } }, required: ["course", "text"], additionalProperties: false },
    run: (d, a) => send(d, a.course, "recommendations", [{ text: str(a.text, 6000) }]) },
];
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const SUGGEST = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

function mcp() {
  const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
  const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
  const fail = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });
  function handle(m) {
    if (!m || typeof m !== "object") return;
    const { id, method, params } = m;
    const isRequest = id !== undefined && id !== null;
    if (method === "initialize") {
      return reply(id, { protocolVersion: (params && params.protocolVersion) || "2025-06-18", capabilities: { tools: {} },
        serverInfo: { name: "tama", title: "TAMA", version: VERSION },
        instructions: "TAMA is the user's course quality and assessment tool (CLOs, SLOs, exams, CLO achievement). Use the tama_get/list/search tools to answer questions about their courses (the data holds no student names or IDs). The tama_suggest tools send CLOs, SLOs, exam questions or Course Report recommendations to TAMA as suggestions: nothing changes until the user adds them in TAMA, so tell the user to open TAMA and click Review." });
    }
    if (method === "ping") return reply(id, {});
    if (method === "tools/list") return reply(id, { tools: TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: Object.assign({ title }, TOOLS.find((x) => x.name === name).write ? SUGGEST : READ_ONLY) })) });
    if (method === "tools/call") {
      const t = TOOLS.find((x) => x.name === (params && params.name));
      if (!t) return fail(id, -32602, `Unknown tool: ${params && params.name}`);
      try {
        const out = t.run(load(), (params && params.arguments) || {});
        return reply(id, { content: [{ type: "text", text: JSON.stringify(out, null, 1) }], structuredContent: out });
      } catch (e) {
        return reply(id, { content: [{ type: "text", text: e instanceof TamaError ? e.message : `TAMA add-on problem: ${e.message}` }], isError: true });
      }
    }
    if (isRequest) return fail(id, -32601, `Method not found: ${method}`);   // notifications need no answer
  }
  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch (e) { send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); continue; }
      if (Array.isArray(m)) m.forEach(handle); else handle(m);
    }
  });
  process.stdin.on("end", () => process.exit(0));
}

/* ------------------------------------------------------------------ start */
const args = process.argv.slice(2);
FOLDER = argValue(args, "--folder");
if (require.main === module) mcp();

module.exports = { findCourses, listCourses, getCourse, cloResults, getQuestions, search };
