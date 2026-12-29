// Finding your way in a test: the difficulty of a question, the "do later" flag, and a drawer listing every question.
import { useEffect, useRef } from 'react';
import { PART_NAMES } from '../lib/client.ts';
import type { Difficulty, Part, Question, Test } from '../lib/types.ts';

const LEVELS: Record<Difficulty, string> = { 1: 'Dễ', 2: 'Vừa', 3: 'Khó' };
const Dots = ({ level }: { level: Difficulty }) => <span className="dots" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} className={i <= level ? 'on' : ''} />)}</span>;
const Flag = () => <svg className="flag" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 1v14M3 2h9l-2.5 3L12 8H3" /></svg>;

/** The line above a question: how hard it is, and a flag to come back to it later. */
export function QuestionTools({ question: { n, difficulty }, flagged = false, onFlag }: { question: Question; flagged?: boolean; onFlag?: () => void }) {
  if (!difficulty && !onFlag) return null;
  return (
    <div className="question-tools">
      {difficulty && <span className="level" data-level={difficulty}><Dots level={difficulty} />{LEVELS[difficulty]}</span>}
      {onFlag && <button className="later" data-flag={n} aria-pressed={flagged} aria-label={`Làm sau câu ${n}`} onClick={onFlag}><Flag />Làm sau</button>}
    </div>
  );
}

export interface MapProps {
  groups: Test['groups'];
  /** Numbers of the questions that have an answer, and of those left for later. */
  chosen: Set<number>; flags: number[];
  current?: number; onJump: (n: number) => void;
}
export function QuestionMap({ groups, chosen, flags, current, onJump }: MapProps) {
  const parts = Map.groupBy(groups, (g) => g.part);
  return [...parts].map(([part, list]: [Part, Test['groups']]) => (
    <section key={part}>
      {parts.size > 1 && <h3 className="small">{PART_NAMES[part]}</h3>}
      <div className="map num">
        {list.flatMap((g) => g.questions).map(({ n, difficulty }) => {
          const done = chosen.has(n), later = flags.includes(n);
          return (
            <button key={n} data-jump={n} className={done ? 'done' : ''} aria-current={n === current || undefined} onClick={() => onJump(n)}
              aria-label={[`Câu ${n}`, done ? 'đã chọn' : 'chưa chọn', later && 'làm sau', difficulty && LEVELS[difficulty]].filter(Boolean).join(', ')}>
              <span className="radio" /><span>{n}{difficulty && <Dots level={difficulty} />}</span>{later && <Flag />}
            </button>
          );
        })}
      </div>
    </section>
  ));
}

/** Opens from the right, over the test but without darkening it. */
export function MapDrawer({ onClose, onReview, ...map }: MapProps & { onClose: () => void; onReview?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), total = map.groups.flatMap((g) => g.questions).length;
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="drawer" aria-label="Danh sách câu" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div>
        <div className="row between"><h2>Danh sách câu</h2><button data-close-map onClick={onClose}>Đóng</button></div>
        <p className="dim small num">Đã chọn {map.chosen.size}/{total}{map.flags.length > 0 && `, làm sau ${map.flags.length}`}</p>
        <p className="legend dim small">{([1, 2, 3] as const).map((level) => <span key={level}><Dots level={level} /> {LEVELS[level]}</span>)}</p>
        <QuestionMap {...map} />
        {onReview && <button className="btn" data-review onClick={onReview}>Xem lại và nộp</button>}
      </div>
    </dialog>
  );
}
export const MapButton = ({ onOpen, label, note }: { onOpen: () => void; label: string; note: string }) => (
  <button data-map className="num" aria-haspopup="dialog" onClick={onOpen}><span aria-hidden="true">☰ </span>{label} <span className="dim small">{note}</span></button>
);
