import { useState } from 'react';
import { authClient, forgetAccount, type Account } from '../lib/auth-client.ts';
import { device } from '../lib/client.ts';
import { SECTIONS, partName, partNote } from '../lib/parts.ts';
import { currentFocus, type Focus } from '../lib/progress.ts';
import { eraseStore, getSnapshot, record, sync } from '../lib/store.ts';
import { useStore } from './hooks.ts';
import { Button } from './ui/button.tsx';
import { Card, CardTitle } from './ui/card.tsx';
import { Checkbox } from './ui/checkbox.tsx';

export function Settings({ account }: { account: Account }) {
  return <div className="mx-auto max-w-2xl space-y-4"><FocusParts /><SignOut account={account} /></div>;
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
