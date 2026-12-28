import { causeOfMiss } from './grading.mjs';
import { showHome, showLoadError } from './home.mjs';
import { reviewQuestions } from './review.mjs';
import { splitId } from './rules.mjs';
import { recapHtml } from './steps.mjs';
import * as store from './store.mjs';
import { LETTERS, PART_NAMES, clock, escape, findQuestion, loadTest, numberOf, onClick, root, show, solutionHtml } from './ui.mjs';

const countBy = (list) => Object.entries(list.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
const row = ([label, value]) => `<span>${label}</span><span>${value}</span>`;

export async function showResults(attempt) {
  const events = store.allEvents().filter((e) => e.attempt === attempt), submit = events.find((e) => e.type === 'submit');
  const answers = events.filter((e) => e.type === 'answer').sort((a, b) => numberOf(a) - numberOf(b));
  let test;
  try { test = await loadTest(splitId(answers[0].question)[0]); } catch { return showLoadError(); }
  const wrong = answers.filter((e) => !e.correct), right = answers.filter((e) => e.correct);

  const item = (e) => {
    const [, q] = findQuestion(test, numberOf(e));
    const note = e.correct ? '' : e.choice == null ? 'bỏ trống' : `${LETTERS[e.choice]}, đúng ${LETTERS[q.answer]}`;
    return `<details class="item" data-item="${q.n}"><summary><b class="num">${q.n}</b><span class="clip en" lang="en">${escape(q.text || q.options[q.answer][0])}</span><span class="dim small">${note}</span></summary><div></div></details>`;
  };
  show(`<div class="page"><button class="dim" data-home>‹ Danh sách đề</button>
    <p class="dim">${escape(test.title)}, ${PART_NAMES[submit?.part ?? answers[0].part]}</p>
    <p class="score num">${right.length}<small>/${answers.length}</small></p><p class="dim num" style="margin:6px 0 18px">${clock(submit?.seconds ?? 0)}</p>
    ${stepStats(answers)}
    ${wrong.length ? `<button class="btn" data-retry>Làm lại ${wrong.length} câu sai</button><p class="dim small" style="margin-top:8px">Các câu này sẽ quay lại từ ngày mai cho tới khi bạn thạo.</p>${weakKinds(answers)}<h2>Câu sai</h2>${wrong.map(item).join('')}` : '<p class="notice good">Đúng hết.</p>'}
    ${right.length ? `<details class="item"><summary><b>Câu đúng (${right.length})</b></summary><div>${right.map(item).join('')}</div></details>` : ''}</div>`, 'results');

  onClick({ '[data-home]': showHome, '[data-retry]': () => reviewQuestions(wrong.map((e) => e.question), 'retry') });
  root.querySelectorAll('[data-item]').forEach((el) => {
    el.ontoggle = () => { // solutions are drawn on first open
      const body = el.querySelector('div');
      if (!el.open || body.innerHTML) return;
      const answer = answers.find((e) => numberOf(e) === Number(el.dataset.item)), [group, question] = findQuestion(test, numberOf(answer));
      body.innerHTML = recapHtml(answer.steps) + solutionHtml(group, question, answer.choice);
    };
  });
}

function weakKinds(answers) {
  const name = (e) => e.kind.replace(/\s*\(.*/, ''), total = Object.fromEntries(countBy(answers.map(name)));
  return `<div class="stats num"><b>Dạng hay sai</b><span></span>${countBy(answers.filter((e) => !e.correct).map(name)).slice(0, 5).map(([kind, n]) => row([escape(kind), `${n}/${total[kind]} sai`])).join('')}</div>`;
}

function stepStats(answers) {
  const stepped = answers.filter((e) => e.steps);
  if (!stepped.length) return '';
  const ratio = (step) => { const list = stepped.filter((e) => e.steps[step]); return list.length && `${list.filter((e) => e.steps[step].correct).length}/${list.length} đúng`; };
  const rows = [
    ['Đoán dạng câu', ratio('kind')], ['Tô từ loại', ratio('color')], ['Tìm dấu hiệu', ratio('clue')],
    ['Loại nhầm đáp án đúng', `${stepped.filter((e) => e.steps.eliminate.wrong).length} câu`], ['Phải xem nghĩa', `${stepped.filter((e) => e.steps.meaning).length} câu`],
  ].filter(([, value]) => value);
  const causes = countBy(stepped.map(causeOfMiss).filter(Boolean));
  return `<div class="stats num"><b>Từng bước của bạn</b><span></span>${rows.map(row).join('')}${causes.length ? `<b style="margin-top:8px">Vì sao sai</b><span></span>${causes.map(([cause, n]) => row([cause, `${n} câu`])).join('')}` : ''}</div>`;
}
