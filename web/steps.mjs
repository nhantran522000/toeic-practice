// Step-by-step mode: name the question kind, colour the words, find the clues, then eliminate
// and choose. Every step is graded, corrected on screen, and recorded.
import { VOCABULARY, cluesFor, expectedColors, gradeClues, gradeColors, kindOf, kindsFor, splitUnits } from './grading.mjs';
import { showHome, showLoadError } from './home.mjs';
import { showResults } from './results.mjs';
import * as store from './store.mjs';
import { COLOR_NAMES, LETTERS, device, escape, loadTest, meaningText, notice, numberOf, onClick, passageHtml, passageMarks, plainOptions, promptHtml, root, settings, show, solutionHtml, stopwatch, tappableHtml, topbar, ui } from './ui.mjs';

const COLORS = ['y', 'b', 'g', 'p'];

/** Summary of the recorded steps of one answer. */
export function recapHtml(steps) {
  if (!steps) return '';
  const { kind, color, clue, eliminate, meaning } = steps, quote = (words) => words.map((w) => `“${escape(w)}”`).join(', '), name = (c) => COLOR_NAMES[c].toLowerCase();
  const rows = [];
  if (kind) rows.push(['Đoán dạng', kind.correct, kind.correct ? escape(kind.expected) : `bạn chọn ${escape(kind.chosen)}, đúng là ${escape(kind.expected)}`]);
  if (color) {
    const wrong = color.wrong.map(([word, used, right]) => `“${escape(word)}” là ${name(right)}, không phải ${name(used)}`).join('; ');
    const missed = color.missed.map(([word, right]) => `“${escape(word)}” (${name(right)})`).join(', ');
    rows.push(['Tô từ loại', color.correct, [wrong && `nhầm ${wrong}`, missed && `sót ${missed}`].filter(Boolean).join('. ') || 'đủ']);
  }
  if (clue) rows.push(['Dấu hiệu', clue.correct, [clue.missed.length && `sót ${quote(clue.missed)}`, clue.extra.length && `thừa ${quote(clue.extra)}`].filter(Boolean).join('. ') || 'đúng chỗ']);
  if (eliminate.list.length) rows.push(['Loại đáp án', !eliminate.wrong, eliminate.wrong ? 'loại nhầm đáp án đúng' : `loại đúng ${eliminate.list.length} đáp án`]);
  if (meaning) rows.push(['Nghĩa đáp án', null, 'đã mở xem nghĩa']);
  return `<ul class="recap">${rows.map(([title, ok, text]) => `<li><b class="${ok === null ? '' : ok ? 'good' : 'bad'}">${title}${ok === null ? '' : ok ? ' ✓' : ' ✗'}</b> ${text}</li>`).join('')}</ul>`;
}

/**
 * Take one question through every step.
 * `onGraded(result)` records the answer and returns the feedback message.
 * @returns {Promise<'next' | 'leave' | 'finish'>}
 */
export function askInSteps(group, question, { left, middle, right, canFinish, onGraded }) {
  const { part } = group, search = cluesFor(group, question), expectedKind = kindOf(question.kind, part), colors = expectedColors(question);
  const wantsColors = part === 5 && expectedKind !== VOCABULARY && settings.coloring && colors.size > 0;
  const sequence = ['kind', wantsColors && 'color', search.clues.length && 'clue', 'choose'].filter(Boolean);
  const titles = { kind: 'Dạng câu', color: 'Tô từ loại', clue: part === 7 ? 'Bằng chứng' : 'Dấu hiệu', choose: 'Chọn đáp án' };
  const steps = { eliminate: { list: [], wrong: false }, meaning: false }, timer = stopwatch();
  let at = 0, total = 0;

  return new Promise((resolve) => {
    const finish = (value) => { timer.stop(); resolve(value); };
    const lap = () => { const s = timer.lap(); total += s; return s; };
    const next = () => { at++; timer.lap(); screens[sequence[at]](); };
    const el = (selector) => root.querySelector(selector);
    const unitEls = () => [...root.querySelectorAll('.unit')].map((e) => [e, Number(e.dataset.unit)]);

    const draw = (content, actions, layout = '') => {
      show(`${topbar(left, middle, right)}<main class="work ${layout}">${content}</main>${actions ? `<div class="bottombar">${actions}</div>` : ''}`, 'exam');
      onClick({ '[data-leave]': () => finish('leave') });
    };
    const trail = () => `<p class="trail">${sequence.map((s, i) => {
      const done = i < at && steps[s];
      return `<span class="${i === at ? 'current' : done ? (done.correct ? 'good' : 'bad') : ''}">${i + 1}. ${titles[s]}${done ? (done.correct ? ' ✓' : ' ✗') : ''}</span>`;
    }).join('')}</p>`;
    /** After grading, the main button moves on. */
    const readyForNext = () => {
      const button = el('[data-next]');
      button.textContent = 'Tiếp';
      button.disabled = false;
      button.onclick = next;
      ui.onKey = (key) => { if (key === 'Enter') next(); };
    };
    const splitLayout = part === 5 ? '' : 'split passage-last';

    const screens = {
      kind() {
        const kinds = kindsFor(part);
        draw(`<div>${trail()}<p class="hint">${part === 7 ? 'Đọc câu hỏi trước. Đây là dạng gì?' : `Câu ${question.n}: chỉ nhìn 4 đáp án. Đây là dạng gì?`}</p>
          ${part === 7 ? promptHtml(question) : ''}${plainOptions(question)}
          <div class="kinds">${kinds.map((k) => `<button data-kind="${k}">${k}</button>`).join('')}</div><div id="feedback" role="status"></div></div>`, '<button class="btn" data-next disabled>Tiếp</button>');
        const choose = (chosen) => {
          if (steps.kind) return;
          const correct = chosen === expectedKind;
          steps.kind = { chosen, expected: expectedKind, correct, seconds: lap() };
          root.querySelectorAll('[data-kind]').forEach((e) => e.classList.toggle('right', e.dataset.kind === expectedKind) || e.classList.toggle('wrong', e.dataset.kind === chosen));
          el('#feedback').innerHTML = notice(correct, correct ? 'Đúng dạng.' : `Đây là dạng ${expectedKind}.`);
          readyForNext();
        };
        onClick({ '[data-kind]': (e) => choose(e.dataset.kind) });
        ui.onKey = (key) => { if (kinds[key - 1]) choose(kinds[key - 1]); };
      },

      color() {
        const pens = COLORS.filter((c) => [...colors.values()].includes(c)), painted = new Map();
        let pen = pens[0];
        draw(`<div class="words">${trail()}<p class="hint" id="progress"></p>${tappableHtml(question.text, splitUnits(question.text, 'word'), group)}
          <div class="pens">${pens.map((c) => `<button class="${c}" data-pen="${c}"><i></i><span></span></button>`).join('')}</div><div id="feedback" role="status"></div>${plainOptions(question)}</div>`,
          '<button class="btn secondary" data-skip>Bỏ qua</button><button class="btn" data-next>Kiểm tra</button>');
        const remaining = (color) => [...colors].filter(([i, c]) => c === color && painted.get(i) !== c).length;
        const refresh = () => {
          el('#progress').textContent = `Tô từ loại, còn ${pens.reduce((sum, c) => sum + remaining(c), 0)} từ`;
          root.querySelectorAll('[data-pen]').forEach((e) => {
            const left = remaining(e.dataset.pen);
            e.setAttribute('aria-pressed', e.dataset.pen === pen);
            e.querySelector('span').textContent = `${COLOR_NAMES[e.dataset.pen]}: ${left ? `còn ${left}` : 'đủ'}`;
          });
        };
        const paint = (e) => {
          const i = Number(e.dataset.unit);
          e.classList.remove(...COLORS);
          if (painted.get(i) === pen) painted.delete(i);
          else { painted.set(i, pen); e.classList.add(pen); }
          refresh();
        };
        const check = () => {
          steps.color = { ...gradeColors(question, painted), seconds: lap() };
          for (const [e, i] of unitEls()) {
            e.classList.remove(...COLORS);
            e.onclick = null;
            if (colors.has(i)) e.classList.add(colors.get(i));
            if (colors.has(i) && painted.get(i) !== colors.get(i)) e.classList.add('missed');
          }
          el('.pens').remove();
          el('[data-skip]').remove();
          el('#progress').textContent = 'Từ loại theo mẫu';
          el('#feedback').innerHTML = notice(steps.color.correct, steps.color.correct ? 'Tô đúng.' : 'Đã sửa lại theo mẫu. Viền đứt là từ bạn sót hoặc nhầm.');
          readyForNext();
        };
        refresh();
        onClick({ '[data-pen]': (e) => { pen = e.dataset.pen; refresh(); }, '.unit': paint, '[data-next]': check, '[data-skip]': next });
        ui.onKey = (key) => { if (key === 'Enter') check(); };
      },

      clue() {
        const { text, units, clues } = search, tapped = new Set(), tappable = tappableHtml(text, units, group);
        draw(`<div class="${part === 7 ? '' : 'words'}">${trail()}<p class="hint" id="progress"></p>${part === 5 ? tappable : promptHtml(question)}<div id="feedback" role="status"></div>${plainOptions(question)}</div>${part === 5 ? '' : tappable}`,
          '<button class="btn" data-next>Kiểm tra</button>', splitLayout);
        if (steps.color) for (const [e, i] of unitEls()) if (colors.has(i)) e.classList.add(colors.get(i));
        const refresh = () => {
          const found = clues.length - gradeClues(search, tapped, part).missed.length;
          el('#progress').textContent = part === 7 ? `Bấm vào câu trong bài chứa bằng chứng. Cần tìm ${clues.length} chỗ.` : `Bấm vào từ là dấu hiệu để chọn đáp án. Đã trúng ${found}/${clues.length}.`;
        };
        const toggle = (e) => {
          const i = Number(e.dataset.unit);
          if (!tapped.delete(i)) tapped.add(i);
          e.classList.toggle('clue', tapped.has(i));
          refresh();
        };
        const check = () => {
          steps.clue = { ...gradeClues(search, tapped, part), seconds: lap() };
          const shown = clues.map((c) => ({ units: c.places.find((p) => p.some((i) => tapped.has(i))) || c.places[0], missed: steps.clue.missed.includes(c.text) }));
          for (const [e, i] of unitEls()) {
            e.classList.toggle('clue', shown.some((c) => c.units.includes(i)));
            e.classList.toggle('missed', shown.some((c) => c.missed && c.units.includes(i)));
            e.onclick = null;
          }
          el('#progress').textContent = part === 7 ? 'Bằng chứng nằm ở' : 'Dấu hiệu là';
          el('#feedback').innerHTML = notice(steps.clue.correct, steps.clue.correct ? 'Đúng chỗ.' : 'Chưa đúng chỗ, đã gạch lại giúp bạn.') + (part === 5 ? '' : clueList());
          readyForNext();
          scrollTo(0, 0);
        };
        refresh();
        onClick({ '.unit': toggle, '[data-next]': check });
        ui.onKey = (key) => { if (key === 'Enter') check(); };
      },

      choose() {
        const dropped = new Set(), marks = question.marks.filter((m) => m.clue || (steps.color && m.color)).map((m) => ({ text: m.text, clue: m.clue, color: steps.color ? m.color : '' }));
        // Meanings stay hidden until asked for, so the log can tell missing vocabulary from missing grammar.
        const option = (o, i) => `<div class="option"><button data-option="${i}"><b>${LETTERS[i]}</b><span><span class="en" lang="en">${escape(o[0])}</span><small hidden>${meaningText(o)}</small></span></button><button class="drop" data-drop="${i}">Loại</button></div>`;
        draw(`<div>${trail()}<p class="hint" id="progress"></p>${part === 5 ? promptHtml(question, marks) : promptHtml(question) + clueList()}
          <div class="options">${question.options.map(option).join('')}</div><button class="dim" data-meaning style="margin-top:8px">Bí nghĩa từ? Xem nghĩa đáp án</button></div>
          ${part === 5 ? '' : passageHtml(group.passage, passageMarks(question, marks))}`, '', splitLayout);
        const refresh = () => { el('#progress').textContent = dropped.size ? `Còn ${4 - dropped.size} đáp án. Loại tiếp hoặc bấm vào đáp án để chọn.` : 'Loại đáp án bạn chắc là sai, rồi bấm vào đáp án để chọn.'; };
        const choose = async (choice) => {
          ui.onKey = null;
          root.querySelectorAll('.options button').forEach((e) => { e.disabled = true; });
          steps.choose = { seconds: lap() };
          steps.eliminate = { list: [...dropped], wrong: dropped.has(question.answer) };
          const correct = choice === question.answer;
          showReview(choice, correct, await onGraded({ choice, correct, seconds: Math.round(total * 10) / 10, steps }));
        };
        const drop = (e) => {
          const i = Number(e.dataset.drop);
          if (!dropped.delete(i)) dropped.add(i);
          e.textContent = dropped.has(i) ? 'Lấy lại' : 'Loại';
          e.previousElementSibling.classList.toggle('dropped', dropped.has(i));
          refresh();
          if (dropped.size === 3) choose([0, 1, 2, 3].find((o) => !dropped.has(o)));
        };
        refresh();
        onClick({
          '[data-option]': (e) => { if (!dropped.has(Number(e.dataset.option))) choose(Number(e.dataset.option)); },
          '[data-drop]': drop,
          '[data-meaning]': (e) => { steps.meaning = true; e.remove(); root.querySelectorAll('.options small').forEach((s) => { s.hidden = false; }); },
        });
        ui.onKey = (key) => { const i = 'abcd'.indexOf(key); if (i >= 0 && !dropped.has(i)) choose(i); };
      },
    };

    const clueList = () => search.clues.map((c) => `<p class="en small" lang="en"><mark class="clue">${escape(c.text)}</mark></p>`).join('');

    function showReview(choice, correct, message) {
      draw(`<div>${notice(correct, message)}<h2>Các bước của bạn</h2>${recapHtml(steps)}${solutionHtml(group, question, choice, false)}</div>${part === 5 ? '' : passageHtml(group.passage, passageMarks(question))}`,
        `${canFinish ? '<button class="btn secondary" data-finish>Kết thúc ở đây</button>' : ''}<button class="btn" data-next>Câu tiếp</button>`, splitLayout);
      onClick({ '[data-next]': () => finish('next'), '[data-finish]': () => finish('finish') });
      ui.onKey = (key) => { if (key === 'Enter' || key === 'ArrowRight') finish('next'); };
    }

    screens.kind();
  });
}

/** One part of a test in step-by-step mode. Answers are saved one by one, so it can be resumed on any device. */
export async function runStepsTest({ attempt, test: testId, part }) {
  let test;
  try { test = await loadTest(testId); } catch { return showLoadError(); }
  const queue = test.groups.filter((g) => g.part === part).flatMap((g) => g.questions.map((q) => [g, q]));
  const answers = () => store.allEvents().filter((e) => e.type === 'answer' && e.attempt === attempt);
  const base = () => ({ t: Date.now(), device, attempt });

  for (const [group, question] of queue) {
    const done = answers();
    if (done.some((e) => numberOf(e) === question.n)) continue;
    const outcome = await askInSteps(group, question, {
      left: 'Tạm nghỉ', middle: `Câu ${done.length + 1}/${queue.length}`, right: done.length ? `đúng ${done.filter((e) => e.correct).length}` : '', canFinish: true,
      async onGraded(result) {
        const answer = { ...base(), id: `${attempt}-${question.n}`, type: 'answer', mode: 'steps', question: `${testId}-${question.n}`, part, kind: question.kind, ...result }, all = [...answers(), answer];
        await store.record(answer, {
          ...base(), id: `draft-${attempt}`, type: 'draft', style: 'steps', test: testId, part, position: 0,
          answers: Object.fromEntries(all.map((e) => [numberOf(e), e.choice])), times: { 0: all.reduce((sum, e) => sum + e.seconds, 0) },
        });
        return result.correct ? 'Đúng.' : 'Chưa đúng. Câu này sẽ quay lại từ ngày mai.';
      },
    });
    if (outcome === 'leave') return showHome();
    if (outcome === 'finish') break;
  }

  const all = answers();
  await store.record({ ...base(), id: `submit-${attempt}`, type: 'submit', style: 'steps', test: testId, part, correct: all.filter((e) => e.correct).length, total: all.length, seconds: Math.round(all.reduce((sum, e) => sum + e.seconds, 0)) });
  showResults(attempt);
}
