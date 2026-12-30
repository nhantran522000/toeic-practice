import { useEffect, useState } from 'react';
import { authClient, saveAccount, type Account } from '../lib/auth-client.ts';
import { Button } from './ui/button.tsx';
import { Card } from './ui/card.tsx';

/** `expired`: the account that was signed in on this device; its work is still here. */
export function Login({ expired }: { expired?: Account }) {
  // Google comes back with `?error=` when it did not work.
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(() => (new URLSearchParams(location.search).has('error') ? 'Chưa đăng nhập được. Thử lại nhé.' : '')), held = expired?.id;
  // When it did work there is a session that the device does not know about yet.
  useEffect(() => {
    void authClient.getSession().then(({ data }) => {
      if (!data || data.user.id === held) return;
      saveAccount(data.user);
      location.replace('/'); // starts clean with this account's own data
    }, () => {});
  }, [held]);
  const signIn = async () => {
    setBusy(true);
    setProblem('');
    const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: '/', errorCallbackURL: '/' }).catch(() => ({ error: { status: 0 } }));
    if (!error) return; // on the way to Google
    setProblem(error.status ? 'Chưa đăng nhập được. Thử lại sau.' : 'Không kết nối được máy chủ. Kiểm tra mạng hoặc Tailscale.');
    setBusy(false);
  };
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center p-4">
      <Card className="space-y-4 text-center">
        <h1 className="text-xl font-semibold">TOEIC Practice</h1>
        {expired && <p>Phiên đăng nhập đã hết hạn. Bài làm vẫn còn trên máy này.</p>}
        <Button variant="outline" data-google className="w-full" disabled={busy} onClick={() => void signIn()}><GoogleMark />Đăng nhập bằng Google</Button>
        {problem && <p role="alert" className="text-bad">{problem}</p>}
        <a href="/privacy" className="inline-block text-sm text-muted-foreground underline">Quyền riêng tư</a>
      </Card>
    </main>
  );
}
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
