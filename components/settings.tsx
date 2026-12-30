import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authClient, forgetAccount, isOwner, type Account } from '../lib/auth-client.ts';
import { device } from '../lib/client.ts';
import { SECTIONS, partName, partNote } from '../lib/parts.ts';
import { currentFocus, type Focus } from '../lib/progress.ts';
import { eraseStore, getSnapshot, record, sync } from '../lib/store.ts';
import { useStore } from './hooks.ts';
import { Button } from './ui/button.tsx';
import { Card, CardTitle } from './ui/card.tsx';
import { Checkbox } from './ui/checkbox.tsx';
import { Field } from './ui/input.tsx';

export function Settings({ account }: { account: Account }) {
  return <div className="mx-auto max-w-2xl space-y-4"><FocusParts />{isOwner(account) && <People account={account} />}<Password /><SignOut account={account} /></div>;
}

const saveFocus = (focus: Focus) => record({ id: `settings-${crypto.randomUUID()}`, t: Date.now(), type: 'settings', device: device(), attempt: 'settings', ...focus });
function FocusParts() {
  const { events } = useStore(), focus = currentFocus(events);
  return (
    <Card>
      <CardTitle>Phần muốn tập trung</CardTitle>
      <p className="mb-4 text-muted-foreground">Đề mới và Luyện tập chỉ lấy các phần bạn chọn. Mỗi nhóm giữ ít nhất một phần.</p>
      <div className="grid gap-6 sm:grid-cols-2">
        {(['LR', 'SW'] as const).map((section) => (
          <fieldset key={section}>
            <legend className="font-semibold">{SECTIONS[section].long}</legend>
            {SECTIONS[section].groups.flatMap(([, parts]) => parts).map((part) => {
              const on = focus[section].includes(part);
              return <label key={part} className="flex min-h-11 items-center gap-3"><Checkbox data-part={part} checked={on} disabled={on && focus[section].length === 1} onCheckedChange={() => void saveFocus({ ...focus, [section]: on ? focus[section].filter((p) => p !== part) : [...focus[section], part] })} /><span>{partName(part)}, {partNote(part)}</span></label>;
            })}
          </fieldset>
        ))}
      </div>
    </Card>
  );
}

/** Runs a request once at a time and keeps the message to show. */
function useAction() {
  const [state, setState] = useState({ busy: false, message: '', failed: false });
  const run = async (work: () => Promise<{ error: { message?: string; status?: number } | null }>, done: string, failed: string) => {
    setState({ busy: true, message: '', failed: false });
    const { error } = await work().catch(() => ({ error: { status: 0 } }));
    setState({ busy: false, message: error ? (error.status ? failed : 'Không có mạng. Thử lại sau.') : done, failed: Boolean(error) });
    return !error;
  };
  const note = state.message && <p role="status" className={state.failed ? 'text-bad' : 'text-good'}>{state.message}</p>;
  return { ...state, run, note };
}
const valuesOf = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return { form: e.currentTarget, values: Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string> }; };

function Password() {
  const { busy, run, note } = useAction();
  const save = async (e: FormEvent<HTMLFormElement>) => {
    const { form, values } = valuesOf(e);
    if (await run(() => authClient.changePassword({ currentPassword: values.current, newPassword: values.next, revokeOtherSessions: true }), 'Đã đổi mật khẩu.', 'Mật khẩu hiện tại chưa đúng.')) form.reset();
  };
  return (
    <Card>
      <CardTitle>Đổi mật khẩu</CardTitle>
      <form className="space-y-3" onSubmit={(e) => void save(e)}>
        <Field label="Mật khẩu hiện tại" name="current" type="password" autoComplete="current-password" required />
        <Field label="Mật khẩu mới, từ 8 ký tự" name="next" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
        <Button type="submit" disabled={busy}>Đổi mật khẩu</Button>{note}
      </form>
    </Card>
  );
}

function SignOut({ account }: { account: Account }) {
  const [state, setState] = useState<'idle' | 'busy' | 'unsent'>('idle');
  const signOut = async () => {
    setState('busy');
    await sync();
    await sync(); // the first call may join a round that started before the last answer
    const { online, pending } = getSnapshot();
    if (!online || pending || (await authClient.signOut().catch(() => ({ error: true }))).error) return setState('unsent');
    forgetAccount();
    await eraseStore(account.id);
    location.reload();
  };
  return (
    <Card>
      <CardTitle>Tài khoản</CardTitle>
      <p className="mb-3">{account.name}, {account.email}</p>
      <Button variant="outline" data-sign-out disabled={state === 'busy'} onClick={() => void signOut()}>Đăng xuất</Button>
      {state === 'unsent' && <p role="alert" className="mt-3 text-bad">Chưa đăng xuất được, vì còn bài chưa gửi lên máy chủ. Kiểm tra mạng rồi thử lại.</p>}
    </Card>
  );
}

function People({ account }: { account: Account }) {
  const client = useQueryClient(), adding = useAction(), changing = useAction(), [resetting, setResetting] = useState<string>();
  const { data, isError } = useQuery({ queryKey: ['people'], queryFn: async () => { const res = await authClient.admin.listUsers({ query: { limit: 100, sortBy: 'createdAt' } }); if (res.error) throw new Error(res.error.message); return res.data.users; } });
  const refresh = () => client.invalidateQueries({ queryKey: ['people'] });
  const add = async (e: FormEvent<HTMLFormElement>) => {
    const { form, values } = valuesOf(e);
    if (await adding.run(() => authClient.admin.createUser({ name: values.name, email: values.email, password: values.password, role: 'user' }), 'Đã tạo tài khoản. Gửi email và mật khẩu này cho người đó.', 'Chưa tạo được. Email này có thể đã có tài khoản.')) { form.reset(); await refresh(); }
  };
  const reset = async (e: FormEvent<HTMLFormElement>, userId: string) => {
    const { values } = valuesOf(e);
    if (await changing.run(() => authClient.admin.setUserPassword({ userId, newPassword: values.password }), 'Đã đặt mật khẩu mới.', 'Chưa đặt được mật khẩu.')) setResetting(undefined);
  };
  const lock = async (userId: string, locked: boolean) => { if (await changing.run(() => (locked ? authClient.admin.unbanUser({ userId }) : authClient.admin.banUser({ userId })), locked ? 'Đã mở khóa.' : 'Đã khóa tài khoản.', 'Chưa đổi được.')) await refresh(); };
  return (
    <Card data-people>
      <CardTitle>Mọi người</CardTitle>
      {isError && <p className="text-bad">Không tải được danh sách. Kiểm tra mạng rồi mở lại trang này.</p>}
      <ul className="divide-y">
        {data?.map((u) => (
          <li key={u.id} className="space-y-2 py-3">
            <p>{u.name}, {u.email}{u.banned && <span className="ml-2 text-bad">Đang khóa</span>}</p>
            {u.id !== account.id && <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setResetting(resetting === u.id ? undefined : u.id)}>Đặt lại mật khẩu</Button><Button variant="outline" disabled={changing.busy} onClick={() => void lock(u.id, Boolean(u.banned))}>{u.banned ? 'Mở khóa' : 'Khóa'}</Button></div>}
            {resetting === u.id && <form className="space-y-3" onSubmit={(e) => void reset(e, u.id)}><Field label="Mật khẩu mới, từ 8 ký tự" name="password" type="text" autoComplete="off" minLength={8} maxLength={128} required /><Button type="submit" disabled={changing.busy}>Lưu mật khẩu</Button></form>}
          </li>
        ))}
      </ul>
      {changing.note}
      <h3 className="mt-4 mb-2 font-semibold">Thêm người</h3>
      <form className="space-y-3" onSubmit={(e) => void add(e)}>
        <Field label="Tên" name="name" autoComplete="off" maxLength={80} required />
        <Field label="Email" name="email" type="email" autoComplete="off" required />
        <Field label="Mật khẩu, từ 8 ký tự" name="password" type="text" autoComplete="off" minLength={8} maxLength={128} required />
        <Button type="submit" disabled={adding.busy}>Tạo tài khoản</Button>{adding.note}
      </form>
    </Card>
  );
}
