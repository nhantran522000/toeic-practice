// Shared state and rendering helpers for every screen.
import { findPhrase } from './grading.mjs';
import { splitId } from './rules.mjs';

export const root = document.getElementById('app');
export const PART_NAMES = { 5: 'Part 5', 6: 'Part 6', 7: 'Part 7', all: 'Cả đề' };
export const COLOR_NAMES = { y: 'Danh từ', b: 'Động từ', g: 'Tính từ', p: 'Trạng từ' };
export const LETTERS = 'ABCD';

/** `screen` is the current screen, `onKey` its keyboard handler. */
export const ui = { screen: 'home', onKey: null, index: [] };

export const device = (() => {
  if (!localStorage.device) {
    const { userAgent } = navigator, name = /iPhone|iPad/.test(userAgent) ? 'iPhone' : /Mac/.test(userAgent) ? 'Mac' : 'other';
    localStorage.device = `${name}-${crypto.randomUUID().slice(0, 4)}`;
  }
  return localStorage.device;
})();

export const settings = {
  get stepByStep() { return localStorage.mode !== 'exam'; },
  set stepByStep(on) { localStorage.mode = on ? 'steps' : 'exam'; },
  get coloring() { return localStorage.coloring !== '0'; },
  set coloring(on) { localStorage.coloring = on ? '1' : '0'; },
};

export const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const shortDate = (day) => `${day.slice(8)}/${day.slice(5, 7)}`;
export function clock(seconds) {
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, pad = (n) => String(n).padStart(2, '0');
  return `${h ? `${h}:${pad(m)}` : m}:${pad(s % 60)}`;
}

export function show(html, screen) {
  Object.assign(ui, { screen, onKey: null });
  root.innerHTML = html;
  scrollTo(0, 0);
}
export function onClick(handlers) {
  for (const [selector, handler] of Object.entries(handlers)) root.querySelectorAll(selector).forEach((el) => { el.onclick = () => handler(el); });
}
/** Redraw without losing the scroll position. */
export function keepScroll(draw) {
  const y = scrollY;
  draw();
  scrollTo(0, y);
}

const tests = new Map();
export async function loadTest(id) {
  if (!tests.has(id)) {
    const res = await fetch(`/tests/${id}.json`);
    if (!res.ok) throw new Error(`test ${id}: ${res.status}`);
    tests.set(id, await res.json());
  }
  return tests.get(id);
}
export const testTitle = (id) => ui.index.find((t) => t.id === id)?.title || id;
export function findQuestion(test, number) {
  for (const group of test.groups) {
    const question = group.questions.find((q) => q.n === number);
    if (question) return [group, question];
  }
}
export const numberOf = (event) => splitId(event.question)[1];

/* Marked text. Marks and tappable units are first written into the raw text as private-use
   characters, then turned into tags after escaping, so offsets never clash with HTML. */
const MARK_BASE = 0xe000, MARK_END = '\uf8ff', UNIT_START = '\uf701', UNIT_END = '\uf702';

function insertMarks(text, marks) {
  const ranges = [];
  marks.forEach((m, i) => {
    const range = findPhrase(text, m.text)[0];
    if (range && !ranges.some((r) => range[0] < r[1] && range[1] > r[0])) ranges.push([...range, i]);
  });
  for (const [a, b, i] of ranges.sort((x, y) => y[0] - x[0])) {
    // A mark may span lines or table cells; wrap each piece separately.
    const wrapped = text.slice(a, b).split(/([\n|])/).map((s) => (/^[\n|]?$|^\s+$/.test(s) ? s : String.fromCharCode(MARK_BASE + i) + s + MARK_END)).join('');
    text = text.slice(0, a) + wrapped + text.slice(b);
  }
  return text;
}
const inline = (text, marks = []) =>
  escape(text)
    .replace(/[\ue000-\uf000]/g, (c) => {
      const m = marks[c.charCodeAt(0) - MARK_BASE];
      return `<mark class="${m.color || ''}${m.clue ? ' clue' : ''}${m.strike ? ' strike' : ''}">`;
    })
    .replaceAll(MARK_END, '</mark>')
    .replace(/\[\[(\d+)\]\]/g, '<span class="blank">$1</span>')
    .replace(/_{3,}/g, '<span class="blank">&nbsp;</span>');

export function passageHtml(text, marks = [], className = '') {
  let out = '', rows = [];
  const flushTable = () => {
    if (!rows.length) return;
    const cells = rows.filter((l) => /[^\s\-|:]/.test(l)).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
    out += `<div class="scroll"><table>${cells.map((row, i) => `<tr>${row.map((c) => (i ? `<td>${inline(c, marks)}</td>` : `<th>${inline(c, marks)}</th>`)).join('')}</tr>`).join('')}</table></div>`;
    rows = [];
  };
  for (const line of insertMarks(text, marks).split('\n')) {
    if (/^\s*\|/.test(line)) { rows.push(line.trim()); continue; }
    flushTable();
    if (/^[-_=*\s]{5,}$/.test(line)) out += '<hr>';
    else if (line.trim()) out += `<p>${inline(line, marks)}</p>`;
  }
  flushTable();
  return `<div class="passage en ${className}" lang="en">${out}</div>`;
}
/** Marks that belong to the passage; those found in the question text are shown there instead. */
export const passageMarks = (question, marks = question.marks) => marks.filter((m) => !question.text.includes(m.text));

export const promptHtml = (question, marks = []) =>
  question.text.trim()
    ? `<p class="prompt en" lang="en"><b class="num">${question.n}.</b> ${inline(insertMarks(question.text, marks), marks)}</p>`
    : `<p class="prompt"><b>Câu ${question.n}</b></p>`;

/** The text with every unit turned into a button carrying its index in `data-unit`. */
export function tappableHtml(text, units, group) {
  let s = text, i = 0;
  for (const [a, b] of [...units].reverse()) s = s.slice(0, a) + UNIT_START + s.slice(a, b) + UNIT_END + s.slice(b);
  const html = group.part === 5 ? `<p class="prompt en" lang="en">${inline(s)}</p>` : passageHtml(s, [], group.part === 6 ? 'words' : '');
  return html.replaceAll(UNIT_START, () => `<button class="unit" data-unit="${i++}">`).replaceAll(UNIT_END, '</button>');
}

const english = (word) => `<span class="en" lang="en">${escape(word)}</span>`;
/** Sentence options have no part of speech; the data marks them with "ý". */
export const meaningText = ([, pos, meaning]) => (pos === 'ý' ? '' : `${escape(pos)} · `) + escape(meaning);

export const optionButtons = (question, picked) =>
  `<div class="options" data-question="${question.n}">${question.options
    .map((o, i) => `<button data-option="${i}" class="${picked === i ? 'picked' : ''}" aria-pressed="${picked === i}"><b>${LETTERS[i]}</b>${english(o[0])}</button>`).join('')}</div>`;
export const plainOptions = (question) => `<div class="options">${question.options.map((o, i) => `<div><b>${LETTERS[i]}</b>${english(o[0])}</div>`).join('')}</div>`;

export function solutionHtml(group, question, choice, withPassage = true) {
  const notes = question.marks.filter((m) => m.clue && m.note);
  const option = (o, i) => {
    const [state, label] = i === question.answer ? ['right', '<i>Đúng</i>'] : i === choice ? ['wrong', '<i>Bạn chọn</i>'] : ['', ''];
    return `<div class="${state}"><b>${LETTERS[i]}</b><span>${english(o[0])}<small>${meaningText(o)}</small></span>${label}</div>`;
  };
  return `${withPassage && group.passage ? passageHtml(group.passage, passageMarks(question)) : ''}
    ${promptHtml(question, question.marks)}
    <div class="options">${question.options.map(option).join('')}</div>
    <div class="solution">
      <p class="dim small">${escape(question.kind)}</p>
      ${notes.length ? `<ul class="clues">${notes.map((m) => `<li><mark class="clue en" lang="en">${escape(m.text)}</mark> ${escape(m.note)}</li>`).join('')}</ul>` : ''}
      <ol>${question.steps.map((s) => `<li>${escape(s)}</li>`).join('')}</ol>
      <p class="verdict">${escape(question.explanation)}</p>
    </div>`;
}

export const topbar = (left, middle, right = '') => `<div class="topbar"><button data-leave>${left}</button><span class="num">${middle}</span><span class="dim small">${right}</span></div>`;
export const notice = (good, text) => `<p class="notice ${good ? 'good' : 'bad'}" role="status">${text}</p>`;

/** Counts seconds while the page is visible. */
export function stopwatch() {
  let start = Date.now(), hiddenAt = 0;
  const onVisibility = () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt) { start += Date.now() - hiddenAt; hiddenAt = 0; }
  };
  document.addEventListener('visibilitychange', onVisibility);
  return {
    lap() { const seconds = Math.round((Date.now() - start) / 100) / 10; start = Date.now(); return seconds; },
    stop() { document.removeEventListener('visibilitychange', onVisibility); },
  };
}
