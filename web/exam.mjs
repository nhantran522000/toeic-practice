// Timed mode: nothing is graded until the test is submitted.
import { showHome, showLoadError } from './home.mjs';
import { showResults } from './results.mjs';
import * as store from './store.mjs';
import { PART_NAMES, clock, device, escape, loadTest, onClick, optionButtons, passageHtml, promptHtml, root, show, ui } from './ui.mjs';

const SECONDS_PER_QUESTION = { 5: 20, 6: 30, 7: 60 }, FULL_TEST_SECONDS = 75 * 60, AUTOSAVE_SECONDS = 15;
let ticker = null;

export async function runExam(draft) {
  let test;
  try { test = await loadTest(draft.test); } catch { return showLoadError(); }
  const run = { attempt: draft.attempt, test: draft.test, part: draft.part, answers: { ...draft.answers }, times: { ...draft.times } };
  const groups = test.groups.filter((g) => run.part === 'all' || g.part === run.part);
  const total = groups.reduce((sum, g) => sum + g.questions.length, 0);
  const target = run.part === 'all' ? FULL_TEST_SECONDS : groups.reduce((sum, g) => sum + g.questions.length * SECONDS_PER_QUESTION[g.part], 0);
  const spent = () => Object.values(run.times).reduce((a, b) => a + b, 0);
  let at = Math.min(draft.position, groups.length - 1), last = Date.now(), ticks = 0;

  const save = (extra = {}) => store.record({
    id: `draft-${run.attempt}`, t: Date.now(), type: 'draft', device, attempt: run.attempt, test: run.test, part: run.part,
    answers: { ...run.answers }, times: { ...run.times }, position: at, ...extra,
  });
  const onVisibility = () => { if (document.hidden) save(); last = Date.now(); };
  const stop = () => { clearInterval(ticker); document.removeEventListener('visibilitychange', onVisibility); };

  clearInterval(ticker);
  document.addEventListener('visibilitychange', onVisibility);
  ticker = setInterval(() => {
    const now = Date.now(), elapsed = Math.min(now - last, 2000) / 1000; // the cap ignores time the machine was asleep
    last = now;
    if (document.hidden) return;
    run.times[at] = (run.times[at] || 0) + elapsed;
    const el = root.querySelector('#clock');
    if (el) { el.textContent = clock(spent()); el.classList.toggle('over', spent() > target); }
    if (++ticks % AUTOSAVE_SECONDS === 0) save();
  }, 1000);

  function showGroup() {
    const group = groups[at], first = group.questions[0].n, end = group.questions.at(-1).n;
    const label = () => `Câu ${first === end ? first : `${first}-${end}`} <span class="dim small">chọn ${Object.keys(run.answers).length}/${total}</span>`;
    show(`<div class="topbar"><button data-leave>Tạm nghỉ</button><button data-overview class="num">${label()}</button><span class="num" title="Mục tiêu ${clock(target)}"><span id="clock" class="${spent() > target ? 'over' : ''}">${clock(spent())}</span><span class="dim small">/${clock(target)}</span></span></div>
      <main class="work ${group.passage ? 'split' : ''}">${group.passage ? passageHtml(group.passage) : ''}<div>${group.questions.map((q) => `<div class="question">${promptHtml(q)}${optionButtons(q, run.answers[q.n])}</div>`).join('')}</div></main>
      <div class="bottombar"><button class="btn secondary" data-back ${at ? '' : 'disabled'}>Trước</button><button class="btn" data-next>${at < groups.length - 1 ? 'Sau' : 'Xem lại và nộp'}</button></div>`, 'exam');

    const go = (i) => {
      if (i < 0) return;
      if (i >= groups.length) return showOverview();
      at = i;
      save();
      showGroup();
    };
    const pick = (number, option) => {
      run.answers[number] = option;
      save();
      root.querySelectorAll(`[data-question="${number}"] button`).forEach((el, i) => { el.classList.toggle('picked', i === option); el.setAttribute('aria-pressed', i === option); });
      root.querySelector('[data-overview]').innerHTML = label();
    };
    onClick({
      '[data-leave]': async () => { stop(); await save(); showHome(); },
      '[data-overview]': showOverview,
      '[data-back]': () => go(at - 1),
      '[data-next]': () => go(at + 1),
      '.options button': (el) => pick(Number(el.parentNode.dataset.question), Number(el.dataset.option)),
    });
    ui.onKey = (key) => {
      if (key === 'ArrowLeft') go(at - 1);
      else if (key === 'ArrowRight' || key === 'Enter') go(at + 1);
      else if (group.questions.length === 1 && 'abcd'.includes(key)) pick(first, 'abcd'.indexOf(key));
    };
  }

  function showOverview() {
    const open = total - Object.keys(run.answers).length;
    show(`<div class="page"><h1>${escape(test.title)}, ${PART_NAMES[run.part]}</h1>
      <p class="dim" style="margin-top:6px">${open ? `Còn ${open} câu chưa chọn. Câu bỏ trống tính là sai.` : 'Đã chọn đủ tất cả các câu.'}</p>
      <div class="grid num">${groups.map((g, i) => g.questions.map((q) => `<button data-group="${i}" class="${q.n in run.answers ? 'filled' : ''}" aria-label="Câu ${q.n}, ${q.n in run.answers ? 'đã chọn' : 'chưa chọn'}">${q.n}</button>`).join('')).join('')}</div>
      <div class="row"><button class="btn" data-submit>Nộp bài</button><button class="btn secondary" data-continue>Làm tiếp</button><button class="dim" data-discard style="margin-left:auto">Bỏ bài này</button></div></div>`, 'exam');
    let confirmed = false;
    onClick({
      '[data-group]': (el) => { at = Number(el.dataset.group); save(); showGroup(); },
      '[data-continue]': showGroup,
      '[data-discard]': async (el) => {
        if (!confirmed) { confirmed = true; el.textContent = 'Bấm lần nữa để bỏ'; return; }
        stop();
        await save({ discarded: true });
        showHome();
      },
      '[data-submit]': async (el) => { el.disabled = true; stop(); await submit(); showResults(run.attempt); },
    });
  }

  function submit() {
    const t = Date.now(), base = { t, device, attempt: run.attempt };
    const answers = groups.flatMap((g, i) => g.questions.map((q) => {
      const choice = run.answers[q.n] ?? null;
      const seconds = Math.round(((run.times[i] || 0) / g.questions.length) * 10) / 10; // time is measured per passage
      return { ...base, id: `${run.attempt}-${q.n}`, type: 'answer', mode: 'exam', question: `${run.test}-${q.n}`, part: g.part, kind: q.kind, choice, correct: choice === q.answer, seconds };
    }));
    return store.record(...answers, { ...base, id: `submit-${run.attempt}`, type: 'submit', test: run.test, part: run.part, correct: answers.filter((a) => a.correct).length, total, seconds: Math.round(spent()) });
  }

  showGroup();
}
