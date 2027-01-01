// What the learner did at one question, in one line.
import type { AnswerEvent, DraftEvent, Step } from './types.ts';

/** Result, time, every option chosen in order, and what else the learner did there. */
export function story(answer: AnswerEvent, { trace = [], notes = {} }: DraftEvent, screen: string) {
  const here = trace.filter(([, , on]) => on === screen || on === answer.question), did = (action: Step[1]) => here.filter((s) => s[1] === action), chosen = did('choose').filter((s) => s[2] === answer.question);
  const opened = chosen[0] && here.findLast((s) => (s[1] === 'open' || s[1] === 'start') && s[0] <= chosen[0][0]), selected = [...new Set(did('select').map((s) => s[3]))];
  return [
    `${answer.question} ${answer.choice === null ? 'BLANK' : answer.correct ? 'right' : 'WRONG'} ${Math.round(answer.seconds)}s`,
    chosen.length && `chose ${chosen.map((s) => 'ABCD'[Number(s[3])]).join(' > ')}${opened ? `, first after ${Math.round((chosen[0][0] - opened[0]) / 1000)}s` : ''}`,
    did('open').length + did('start').length > 1 && `opened ${did('open').length + did('start').length} times`,
    did('flag').length > did('unflag').length && 'flagged', did('away').length && `left the page ${did('away').length} times`,
    selected.length && `selected: ${selected.join(' / ')}`, notes[screen]?.trim() && `note: ${notes[screen].trim().replace(/\s+/g, ' ')}`,
  ].filter(Boolean).join(' | ');
}
