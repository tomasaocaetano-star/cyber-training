#!/usr/bin/env node
/* Validate questions.json.   Usage:  node validate.js [path/to/questions.json] */
const fs = require("fs");
const file = process.argv[2] || "questions.json";
const db = JSON.parse(fs.readFileSync(file, "utf8"));
const errs = [], warn = [];
const err = (id, m) => errs.push(`${id}: ${m}`);

const KINDS = ["email", "sms", "chat", "call", "wifi", "browser", "mfa", "situation"];
const REQ = {
  email: ["fromName", "fromAddr", "subject", "date", "body"], sms: ["sender", "messages"],
  chat: ["app", "contact", "messages"], call: ["caller", "label", "transcript"],
  wifi: ["location", "networks"], browser: ["url", "title", "text", "button"],
  mfa: ["time", "count", "app", "text"], situation: ["icon", "title", "text"]
};

const topics = Object.keys(db.topics || {});
if (!topics.length) err("topics", "no topics defined");
topics.forEach(t => { const v = db.topics[t]; if (!v.title || !v.icon) err(t, "needs title and icon"); if (!(v.videos || []).length) err(t, "needs at least one video id"); });

const ids = new Set(), perTopic = {};
for (const q of db.questions || []) {
  const id = q.id || "(no id)";
  if (ids.has(q.id)) err(id, "duplicate id"); ids.add(q.id);
  if (!topics.includes(q.topic)) err(id, `unknown topic "${q.topic}"`);
  perTopic[q.topic] = (perTopic[q.topic] || 0) + 1;
  if (![1, 2, 3].includes(q.difficulty)) err(id, "difficulty must be 1, 2 or 3");
  if (typeof q.legit !== "boolean") err(id, "legit must be true or false");
  const s = q.scene || {};
  if (!KINDS.includes(s.kind)) err(id, `unknown scene.kind "${s.kind}"`);
  else REQ[s.kind].forEach(f => { if (s[f] === undefined || s[f] === "") err(id, `scene.${f} missing`); });
  if (s.kind === "email") {
    const n = (s.links || []).length;
    for (let i = 0; i < n; i++) if (!s.body.includes(`[link:${i}]`)) err(id, `body is missing [link:${i}]`);
    (s.body.match(/\[link:(\d+)\]/g) || []).forEach(m => { if (+m.match(/\d+/)[0] >= n) err(id, `${m} has no matching links entry`); });
  }
  if (!Array.isArray(q.options) || q.options.length !== 4) err(id, "needs exactly 4 options");
  else {
    if (new Set(q.options).size !== 4) err(id, "options must be unique");
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) err(id, "answer must be 0-3");
    else {
      const isLegitOpt = q.options[q.answer] === "@LEGIT";
      if (q.legit !== isLegitOpt) err(id, "legit flag and the correct option disagree (legit questions must have @LEGIT as the answer)");
    }
  }
  if (!q.question) err(id, "question text missing");
  const sentences = (q.feedback || "").split(/(?<=[.!?])\s+/).filter(Boolean).length;
  if (sentences < 2) warn.push(`${id}: feedback should be 2 sentences (found ${sentences})`);
  if (sentences > 3) warn.push(`${id}: feedback is long (${sentences} sentences)`);
}

// placeholders must exist in vars
const vars = db.vars || {};
const text = JSON.stringify(db.questions);
new Set((text.match(/\{\{(\w+)\}\}/g) || []).map(m => m.slice(2, -2))).forEach(v => { if (!(v in vars)) errs.push(`placeholder {{${v}}} is not defined in "vars"`); });

// draw plan must be satisfiable: initial needs 2x quota (attempt 1 + retake), refresher needs 1x
for (const [mode, mult] of [["initial", 2], ["refresher", 1]]) {
  const plan = (db.plan || {})[mode]; if (!plan) { errs.push(`plan.${mode} missing`); continue; }
  let total = 0;
  for (const [t, n] of Object.entries(plan.quota)) {
    total += n;
    if (!topics.includes(t)) errs.push(`plan.${mode}: unknown topic ${t}`);
    else if ((perTopic[t] || 0) < n * mult) warn.push(`plan.${mode}: topic ${t} has ${perTopic[t] || 0} questions, wants ${n * mult} so a retake can use fresh ones`);
  }
  console.log(`plan.${mode}: ${total} questions per attempt`);
}
const legit = (db.questions || []).filter(q => q.legit).length;
console.log(`${(db.questions || []).length} questions (${legit} genuine-message items) · per topic:`, perTopic);
warn.forEach(w => console.log("WARN  " + w));
errs.forEach(e => console.log("ERROR " + e));
console.log(errs.length ? `\n${errs.length} error(s)` : "\nOK — database is valid");
process.exit(errs.length ? 1 : 0);
