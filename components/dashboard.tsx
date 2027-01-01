// Read only: feedback, what to do next, charts, and what is still going wrong.
import { useMemo, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { shortDate, titleOf, type Bank } from '../lib/client.ts';
import { partName, partNote } from '../lib/parts.ts';
import { dashboard, type DashboardData } from '../lib/progress.ts';
import { useNow, useStore, useRound } from './hooks.ts';
import { Card, CardTitle } from './ui/card.tsx';

const RECENT = 8, KINDS = 4;
export function Dashboard({ bank, onResults }: { bank: Bank; onResults: (attempt: string) => void }) {
  const { events } = useStore(), now = useNow(), round = useRound(bank), words = round.words.length, questions = round.questions.length, data = useMemo(() => dashboard(events, now, { words, questions }), [events, now, words, questions]);
  const scored = data.tests.filter((t) => t.percent !== undefined);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2" data-feedback>
        <CardTitle>Nhận xét</CardTitle>
        {data.feedback ? <><p className="whitespace-pre-line">{data.feedback.text}</p><p className="mt-2 text-sm text-muted-foreground">Viết ngày {shortDate(data.feedback.t)}{data.feedback.model && ` · ${data.feedback.model}`}</p></> : <p className="text-muted-foreground">Chưa có nhận xét. Nộp bài hôm nay, sau 00:00 sẽ có nhận xét.</p>}
      </Card>
      <Card className="lg:col-span-2" data-advice>
        <CardTitle>Nên làm gì tiếp</CardTitle>
        <ul className="list-disc space-y-1 pl-5">{data.advice.map((a) => <li key={a}>{a}</li>)}</ul>
      </Card>
      <Card><CardTitle>Số câu mỗi ngày</CardTitle><Days days={data.days} /></Card>
      <Card><CardTitle>Tỉ lệ đúng theo Part</CardTitle>{data.parts.length ? <Parts parts={data.parts} /> : <Empty>Nộp một đề để có số liệu.</Empty>}</Card>
      <Card>
        <CardTitle>Các đề đã nộp</CardTitle>
        {scored.length > 1 && <Scores tests={scored} />}
        {data.tests.length ? (
          <ul className="divide-y">{data.tests.slice(-RECENT).reverse().map((t) => <li key={t.attempt}><button type="button" data-result={t.attempt} className="flex min-h-11 w-full items-center justify-between gap-3 py-1.5 text-left hover:text-link" onClick={() => onResults(t.attempt)}><span className="min-w-0">{titleOf(bank, t.test)}<span className="ml-2 text-sm text-muted-foreground">{shortDate(t.t)}</span></span><span className="shrink-0 font-medium tabular-nums">{t.label}</span></button></li>)}</ul>
        ) : <Empty>Chưa nộp đề nào.</Empty>}
      </Card>
      <Card data-mistakes>
        <CardTitle>Cần xem lại</CardTitle>
        {data.waiting > 0 && <p className="mb-3">{data.waiting} câu Speaking, Writing chờ chấm.</p>}
        {data.mistakes.length ? (
          <ul className="space-y-3">{data.mistakes.map((m) => (
            <li key={m.part}>
              <p className="flex justify-between gap-3 font-medium"><span>{partName(m.part)}, {partNote(m.part)}</span><span className="shrink-0 tabular-nums">{m.count} câu</span></p>
              {m.kinds.length > 1 && <p className="text-muted-foreground">{m.kinds.slice(0, KINDS).map(([kind, count]) => `${kind} (${count})`).join(', ')}</p>}
            </li>
          ))}</ul>
        ) : <Empty>Không còn câu sai nào.</Empty>}
      </Card>
    </div>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;

const AXIS = { stroke: 'var(--border)', tick: { fill: 'var(--muted-foreground)', fontSize: 13 }, tickLine: false } as const;
const TIP = { contentStyle: { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8 }, labelStyle: { color: 'var(--muted-foreground)' }, itemStyle: { color: 'var(--foreground)' } } as const;
const dayLabel = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

function Days({ days }: { days: DashboardData['days'] }) {
  return (
    <div className="h-48" role="img" aria-label={`Số câu mỗi ngày trong 14 ngày: ${days.map((d) => `${dayLabel(d.day)} ${d.count}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={days} margin={{ top: 8, right: 4, bottom: 0, left: -20 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="day" tickFormatter={dayLabel} interval="preserveStartEnd" minTickGap={16} {...AXIS} />
          <YAxis allowDecimals={false} axisLine={false} {...AXIS} />
          <Tooltip cursor={{ fill: 'var(--accent)' }} labelFormatter={(d) => dayLabel(String(d))} formatter={(n) => [`${n} câu`]} separator="" {...TIP} />
          <Bar dataKey="count" name="" fill="var(--link)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
function Scores({ tests }: { tests: DashboardData['tests'] }) {
  const points = tests.slice(-20).map((t, i) => ({ ...t, i }));
  return (
    <div className="mb-3 h-40" role="img" aria-label="Phần trăm đúng của các đề đã nộp, cũ trước mới sau">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="i" tickFormatter={(i: number) => shortDate(points[i].t)} minTickGap={24} {...AXIS} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(n) => `${n}%`} axisLine={false} {...AXIS} />
          <Tooltip labelFormatter={(i) => shortDate(points[Number(i)]?.t ?? 0)} formatter={(n) => [`Đúng ${n}%`]} separator="" {...TIP} />
          <Line dataKey="percent" name="" stroke="var(--link)" strokeWidth={2} dot={{ r: 4, fill: 'var(--link)', stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
function Parts({ parts }: { parts: DashboardData['parts'] }) {
  return (
    <ul className="space-y-3">{parts.map(({ part, right, total }) => (
      <li key={part}>
        <p className="flex justify-between gap-3"><span>{partName(part)}</span><span className="tabular-nums">{Math.round((100 * right) / total)}% <span className="text-muted-foreground">({right}/{total})</span></span></p>
        <div className="mt-1 h-2 rounded-full bg-accent"><div className="h-full rounded-full bg-link" style={{ width: `${(100 * right) / total}%` }} /></div>
      </li>
    ))}</ul>
  );
}
