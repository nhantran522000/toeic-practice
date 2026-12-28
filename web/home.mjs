import { runExam } from './exam.mjs';
import { showResults } from './results.mjs';
import { reviewQuestions } from './review.mjs';
import { computeProgress, dayOf, dueQuestions, splitId } from './rules.mjs';
import { runStepsTest } from './steps.mjs';
import * as store from './store.mjs';
import { PART_NAMES, clock, escape, keepScroll, onClick, settings, shortDate, show, testTitle, ui } from './ui.mjs';

let openTest = null, updateReady = false;

/** A new version is installed: reload now if idle, otherwise on the next visit to this screen. */
export function applyUpdate() {
  updateReady = true;
  if (ui.screen === 'home') location.reload();
}

export function showHome() {
  if (updateReady) return location.reload();
  const progress = computeProgress(store.allEvents()), due = dueQuestions(progress, dayOf(Date.now()));
  const learning = Object.values(progress.questions).filter((q) => !q.mastered);
  const mastered = Object.values(progress.tests).filter((t) => t.mastered).length;
  const collections = Object.groupBy(ui.index, (t) => t.title.replace(/ Test \d+$/, ''));

  show(`<div class="page">
    <div class="row between"><h1>Luyện đề</h1><span class="dim small num">${mastered}/${ui.index.length} đề đã thạo</span></div>
    ${dueHtml(due, learning)}
    ${progress.drafts.slice(0, 3).map(draftHtml).join('')}
    ${Object.entries(collections).map(([title, tests]) => `<section class="collection"><h2>${escape(title)}</h2>${tests.map((t) => testHtml(t, progress)).join('')}</section>`).join('')}
    <p class="dim small" style="margin-top:28px" id="sync">${syncText()}</p>
  </div>`, 'home');

  onClick({
    '[data-review]': () => reviewQuestions(due, 'review'),
    '[data-draft]': (el) => {
      const draft = progress.drafts.find((d) => d.attempt === el.dataset.draft);
      (draft.style === 'steps' ? runStepsTest : runExam)(draft);
    },
    '[data-test]': (el) => { openTest = openTest === el.dataset.test ? null : el.dataset.test; keepScroll(showHome); },
    '[data-mode]': (el) => { settings.stepByStep = el.dataset.mode === 'steps'; keepScroll(showHome); },
    '[data-coloring]': (el) => { settings.coloring = el.checked; },
    '[data-results]': (el) => showResults(el.dataset.results),
    '[data-start]': (el) => {
      const part = el.dataset.start === 'all' ? 'all' : Number(el.dataset.start);
      (settings.stepByStep ? runStepsTest : runExam)({ attempt: crypto.randomUUID(), test: openTest, part, answers: {}, times: {}, position: 0 });
    },
  });
}

function dueHtml(due, learning) {
  if (due.length) return `<button class="task" data-review><span class="count num">${due.length}</span><span><b>Ôn câu đã sai</b><span class="dim small">Đến hạn hôm nay</span></span><span class="arrow">›</span></button>`;
  if (!learning.length) return '';
  const next = learning.map((q) => q.due).sort()[0];
  return `<p class="dim" style="margin-top:12px">Hôm nay không có câu nào phải ôn. ${learning.length} câu đang chờ, gần nhất ngày ${shortDate(next)}.</p>`;
}

function draftHtml(d) {
  const spent = Object.values(d.times).reduce((a, b) => a + b, 0);
  return `<button class="task" data-draft="${escape(d.attempt)}"><span><b>Làm tiếp ${escape(testTitle(d.test))}</b><span class="dim small num">${PART_NAMES[d.part]}${d.style === 'steps' ? ', từng bước' : ''} · đã chọn ${Object.keys(d.answers).length} câu · ${clock(spent)}</span></span><span class="arrow">›</span></button>`;
}

function testHtml(test, progress) {
  const state = progress.tests[test.id], open = openTest === test.id;
  const chip = (p) => {
    const score = state?.parts[p];
    return `<span class="${!score ? '' : score.correct === score.total ? 'perfect' : 'filled'}">${score ? `${score.correct}/${score.total}` : `P${p}`}</span>`;
  };
  return `<div class="test">
    <button data-test="${test.id}" aria-expanded="${open}">
      <span class="name">${escape(test.title.match(/Test \d+$/)?.[0] ?? test.title)}${state?.mastered ? ' <span class="badge">Thạo</span>' : ''}</span>
      <span class="scores num">${[5, 6, 7].map(chip).join('')}</span>
    </button>
    ${open ? partsHtml(test, state, progress) : ''}
  </div>`;
}

function partsHtml(test, state, progress) {
  const steps = settings.stepByStep, learning = Object.entries(progress.questions).filter(([id, q]) => splitId(id)[0] === test.id && !q.mastered).length;
  const partRow = (p) => {
    const score = state?.parts[p];
    return `<div class="row"><div><b>Part ${p}</b> <span class="dim small num">${test.counts[p]} câu${score ? ` · ${score.correct}/${score.total} · ${clock(score.seconds)}` : ''}</span></div>
      ${score ? `<button class="btn secondary" data-results="${escape(score.attempt)}">Xem lại</button>` : ''}<button class="btn" data-start="${p}">${score ? 'Làm lại' : 'Làm'}</button></div>`;
  };
  return `<div class="parts">
    <div class="switch"><button data-mode="steps" aria-pressed="${steps}">Từng bước</button><button data-mode="exam" aria-pressed="${!steps}">Thi thử</button></div>
    <p class="dim small">${steps ? 'Đoán dạng, tìm dấu hiệu, loại đáp án, rồi xem giải ngay từng câu.' : 'Có đồng hồ, nộp bài xong mới biết đúng sai.'}</p>
    ${steps ? `<label class="check"><input type="checkbox" data-coloring ${settings.coloring ? 'checked' : ''}>Có bước tô từ loại ở Part 5</label>` : ''}
    ${learning ? `<p class="dim small">Còn ${learning} câu đang ôn lại.</p>` : ''}
    ${[5, 6, 7].filter((p) => test.counts[p]).map(partRow).join('')}
    ${steps ? '' : '<div class="row"><div><b>Cả đề</b> <span class="dim small">75 phút</span></div><button class="btn" data-start="all">Làm</button></div>'}
  </div>`;
}

function syncText() {
  const pending = store.pendingCount();
  if (store.status.online === false) return pending ? `Chưa nối được server, ${pending} mục sẽ tự gửi sau` : 'Chưa nối được server, vẫn làm bài được';
  if (pending) return 'Đang gửi nhật ký…';
  return store.status.online ? 'Đã gửi hết nhật ký' : '';
}

export function showLoadError() {
  show(`<div class="page"><h1>Chưa tải được đề này</h1><p style="margin:12px 0 20px">Đề chưa có sẵn trên máy. Kiểm tra kết nối tới server rồi thử lại.</p><button class="btn">Về danh sách đề</button></div>`, 'error');
  onClick({ '.btn': showHome });
}
