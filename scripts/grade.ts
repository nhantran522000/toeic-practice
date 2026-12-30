// node scripts/grade.ts list [email]                 Spoken and written replies that wait for a grade, as JSON.
// node scripts/grade.ts save [email] < grades.json   [{ "response": "<id>", "score": 2, "comment": "...", "sample": "..." }]
import fs from 'node:fs';
import { openAccountLog, readBank, serverEvent } from '../lib/account-log.ts';
import { ALL_PARTS, maxScore, passes } from '../lib/parts.ts';
import { gradesOf, isEmpty } from '../lib/progress.ts';
import { buildScreens } from '../lib/screens.ts';
import type { GradeEvent, ResponseEvent, SwTest } from '../lib/types.ts';

const [, , command, email] = process.argv, log = openAccountLog(email);
const replies = log.events.filter((e): e is ResponseEvent => e.type === 'response' && !isEmpty(e));
if (command === 'list') {
  const graded = gradesOf(log.events), screens = (readBank<SwTest[]>('sw') ?? []).flatMap((sw) => buildScreens({ sw }, ALL_PARTS));
  console.log(JSON.stringify(replies.filter((r) => !graded.has(r.id)).map((r) => {
    const screen = screens.find((s) => s.key === r.question);
    return { response: r.id, question: r.question, max: maxScore(r.part), prompt: screen?.questions[0].text, passage: screen?.passage, image: screen?.image, text: r.text, recording: r.recording && (log.recordingFile(r.recording) ?? 'not uploaded yet') };
  }), null, 1));
} else if (command === 'save') {
  const list: unknown = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (!Array.isArray(list)) throw new Error('expected an array');
  const grades = list.map((g: { response?: unknown; score?: unknown; comment?: unknown; sample?: unknown }): GradeEvent => {
    const reply = replies.find((r) => r.id === g.response);
    if (!reply) throw new Error(`no such reply: ${g.response}`);
    const max = maxScore(reply.part);
    if (!Number.isInteger(g.score) || Number(g.score) < 0 || Number(g.score) > max) throw new Error(`${reply.id}: the score goes from 0 to ${max}`);
    if (typeof g.comment !== 'string' || !g.comment.trim() || (g.sample !== undefined && typeof g.sample !== 'string')) throw new Error(`${reply.id}: write a comment`);
    return { ...serverEvent('grade'), type: 'grade', response: reply.id, score: Number(g.score), max, passed: passes(Number(g.score), max), comment: g.comment, ...(g.sample && { sample: g.sample }) };
  });
  log.add(grades);
  console.log(`saved ${grades.length} grades for ${log.name}`);
} else throw new Error('use: grade.ts list|save [email]');
log.close();
