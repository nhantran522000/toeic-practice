// Page furniture shared by the question screens.
import { useEffect, useState, type ReactNode } from 'react';
import { loadTest } from '../lib/client.ts';
import type { Test } from '../lib/types.ts';
import { useScrollTop } from './hooks.ts';

export interface BarProps { left: string; middle: ReactNode; right?: string; onLeave: () => void;
  /** A line above the question, such as its difficulty. */
  tools?: ReactNode;
}

export const Loading = () => <p className="loading">Đang mở…</p>;
export const Notice = ({ good, children }: { good: boolean; children: ReactNode }) => <p className={`notice ${good ? 'good' : 'bad'}`} role="status">{children}</p>;

/** One question screen: top bar, content, and an optional bottom bar. Starts at the top of the page. */
export function Frame({ bar, layout = '', actions, children }: { bar: BarProps; layout?: string; actions?: ReactNode; children: ReactNode }) {
  useScrollTop();
  return (
    <>
      <div className="topbar"><button data-leave onClick={bar.onLeave}>{bar.left}</button><span className="num">{bar.middle}</span><span className="dim small">{bar.right}</span></div>
      {bar.tools && <div className={`tools ${layout}`}>{bar.tools}</div>}
      <main className={`work ${layout}`}>{children}</main>
      {actions && <div className="bottombar">{actions}</div>}
    </>
  );
}

export function LoadError({ onHome }: { onHome: () => void }) {
  return (
    <div className="page">
      <h1>Chưa tải được đề này</h1>
      <p style={{ margin: '12px 0 20px' }}>Đề chưa có sẵn trên máy. Kiểm tra kết nối tới server rồi thử lại.</p>
      <button className="btn" onClick={onHome}>Về danh sách đề</button>
    </div>
  );
}

/** Loads a test, then renders its children with it. */
export function WithTest({ id, onHome, children }: { id: string; onHome: () => void; children: (test: Test) => ReactNode }) {
  const [loaded, setLoaded] = useState<{ id: string; test: Test | null }>();
  useEffect(() => {
    let current = true;
    const finish = (test: Test | null) => { if (current) setLoaded({ id, test }); };
    loadTest(id).then(finish, () => finish(null));
    return () => { current = false; };
  }, [id]);
  if (loaded?.id !== id) return <Loading />;
  return loaded.test ? children(loaded.test) : <LoadError onHome={onHome} />;
}
