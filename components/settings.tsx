import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { authClient, forgetAccount, googleProblem, providers, type Account } from '../lib/auth-client.ts';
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
  return <div className="mx-auto max-w-2xl space-y-4"><FocusParts /><SignIn /><SignOut account={account} /></div>;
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

/** Ways to sign in: change the password if there is one, connect Google if the server offers it. */
function SignIn() {
  const { data } = useQuery({ queryKey: ['sign-in'], queryFn: async () => {
    const [{ google }, { data: linked }] = await Promise.all([providers(), authClient.listAccounts()]);
    return { google, linked: linked?.map((a) => a.providerId) ?? [] };
  } });
  const [problem] = useState(googleProblem);
  if (!data) return null;
  return (
    <>
      {data.google && (
        <Card>
          <CardTitle>Google</CardTitle>
          {data.linked.includes('google') ? <p>Đã nối. Bạn đăng nhập được bằng Google.</p> : <Button variant="outline" data-link-google onClick={() => void authClient.linkSocial({ provider: 'google', callbackURL: '/', errorCallbackURL: '/' })}>Nối tài khoản Google</Button>}
          {problem && <p role="alert" className="mt-3 text-bad">{problem}</p>}
        </Card>
      )}
      {data.linked.includes('credential') && <Password />}
    </>
  );
}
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
