// Due reviews are answered directly, because speed counts. Retries go step by step.
import { showHome, showLoadError } from './home.mjs';
import { FAST_SECONDS, computeProgress, splitId } from './rules.mjs';
import { askInSteps } from './steps.mjs';
import * as store from './store.mjs';
import { device, escape, findQuestion, loadTest, notice, onClick, optionButtons, passageHtml, passageMarks, promptHtml, show, shortDate, solutionHtml, stopwatch, testTitle, topbar, ui } from './ui.mjs';

/** @param {string[]} ids @param {'review' | 'retry'} mode */
export async function reviewQuestions(ids, mode) {
  const queue = ids.map((id) => [id, mode]), attempt = crypto.randomUUID();
  while (queue.length) {
    const [id, how] = queue.shift(), [testId, number] = splitId(id);
    let test;
    try { test = await loadTest(testId); } catch { return showLoadError(); }
    const [group, question] = findQuestion(test, number);
    const save = async (result) => {
      await store.record({ id: crypto.randomUUID(), t: Date.now(), type: 'answer', mode: how, device, attempt, question: id, part: group.part, kind: question.kind, ...result });
      if (!result.correct) queue.push([id, 'retry']); // comes back at the end of this session
    };
    const ask = how === 'retry' ? retry : answerDirectly;
    if ((await ask({ id, group, question, save, left: queue.length + 1, title: escape(testTitle(testId)) })) === 'leave') return showHome();
  }
  show(`<div class="page"><h1>Xong ${ids.length} câu</h1><p style="margin:10px 0 20px">Câu nào chưa thạo sẽ tự quay lại đúng ngày hẹn.</p><button class="btn">Về danh sách đề</button></div>`, 'done');
  onClick({ '.btn': showHome });
}

const MISSED = 'Chưa đúng. Câu này sẽ quay lại cuối lượt và ngày mai.';

const retry = ({ group, question, save, left, title }) => askInSteps(group, question, {
  left: 'Dừng', middle: `Làm lại, còn ${left} câu`, right: title,
  async onGraded(result) {
    await save(result);
    return result.correct ? 'Đúng. Ngày mai câu này sẽ quay lại để chắc là bạn nhớ.' : MISSED;
  },
});

function answerDirectly({ id, group, question, save, left, title }) {
  return new Promise((resolve) => {
    const timer = stopwatch(), bar = topbar('Dừng', `Ôn, còn ${left} câu`, title), layout = group.passage ? 'split' : '';
    const stateNow = () => computeProgress(store.allEvents()).questions[id];
    let answered = false;

    const choose = async (choice) => {
      if (answered) return;
      answered = true;
      const seconds = timer.lap(), correct = choice === question.answer, before = stateNow();
      timer.stop();
      await save({ choice, correct, seconds });
      show(`${bar}<main class="work ${layout}">${group.passage ? passageHtml(group.passage, passageMarks(question)) : ''}<div>${notice(correct, feedback(correct, seconds, before, stateNow()))}${solutionHtml(group, question, choice, false)}</div></main><div class="bottombar"><button class="btn" data-next>Tiếp</button></div>`, 'review');
      onClick({ '[data-leave]': () => resolve('leave'), '[data-next]': () => resolve('next') });
      ui.onKey = (key) => { if (key === 'Enter' || key === 'ArrowRight') resolve('next'); };
    };

    show(`${bar}<main class="work ${layout}">${group.passage ? passageHtml(group.passage) : ''}<div class="question">${promptHtml(question)}${optionButtons(question)}</div></main>`, 'review');
    onClick({ '[data-leave]': () => { timer.stop(); resolve('leave'); }, '.options button': (el) => choose(Number(el.dataset.option)) });
    ui.onKey = (key) => { if ('abcd'.includes(key)) choose('abcd'.indexOf(key)); };
  });
}

function feedback(correct, seconds, before, after) {
  if (!correct) return MISSED;
  if (after.mastered) return 'Đúng 3 lần, câu này đã thạo.';
  if (after.level === before.level) return `Đúng nhưng mất ${Math.round(seconds)} giây. Cần trong ${FAST_SECONDS} giây, hẹn lại ngày ${shortDate(after.due)}.`;
  return `Đúng ${after.level}/3 lần. Gặp lại ngày ${shortDate(after.due)}.`;
}
