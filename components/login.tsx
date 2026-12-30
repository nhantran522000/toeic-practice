import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { authClient, googleProblem, providers, saveAccount, type Account } from '../lib/auth-client.ts';
import { Button } from './ui/button.tsx';
import { Card } from './ui/card.tsx';
import { Field } from './ui/input.tsx';

function enter(user: Account) {
  saveAccount(user);
  location.replace('/'); // starts clean with this account's own data
}
const messageFor = (status: number, signingUp: boolean) => {
  if (status === 429) return 'Thử nhiều lần quá. Chờ một phút rồi thử lại.';
  if (signingUp) return status === 422 ? 'Email này đã có tài khoản. Hãy đăng nhập.' : 'Chưa đăng ký được. Kiểm tra lại email và mật khẩu.';
  return status === 401 ? 'Email hoặc mật khẩu chưa đúng.' : 'Chưa đăng nhập được. Thử lại sau.';
};

/** `expired`: the account that was signed in on this device; its work is still here. */
export function Login({ expired }: { expired?: Account }) {
  const { data } = useQuery({ queryKey: ['providers'], queryFn: providers });
  const [signingUp, setSigningUp] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(googleProblem), held = expired?.id;
  // Google comes back with a session that the device does not know about yet.
  useEffect(() => { void authClient.getSession().then(({ data }) => { if (data && data.user.id !== held) enter(data.user); }, () => {}); }, [held]);

  const run = async (work: () => Promise<{ data: { user?: Account } | null; error: { status: number } | null }>) => {
    setBusy(true);
    setProblem('');
    const { data, error } = await work().catch(() => ({ data: null, error: { status: 0 } }));
    if (data?.user) return enter(data.user);
    if (error) { setProblem(error.status ? messageFor(error.status, signingUp) : 'Không kết nối được máy chủ. Kiểm tra mạng hoặc Tailscale.'); setBusy(false); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    void run(() => (signingUp ? authClient.signUp.email({ name, email, password }) : authClient.signIn.email({ email, password })));
  };
  const google = () => run(async () => ({ data: null, error: (await authClient.signIn.social({ provider: 'google', callbackURL: '/', errorCallbackURL: '/' })).error }));
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center p-4">
      <Card>
        <h1 className="text-xl font-semibold">{signingUp ? 'Đăng ký' : 'Đăng nhập'}</h1>
        {expired && <p className="mt-2">Phiên đăng nhập đã hết hạn. Bài làm vẫn còn trên máy này.</p>}
        {data?.google && (
          <>
            <Button variant="outline" data-google className="mt-4 w-full" disabled={busy} onClick={() => void google()}><GoogleMark />Tiếp tục với Google</Button>
            <p className="mt-4 flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">hoặc dùng email</p>
          </>
        )}
        <form className="mt-4 space-y-4" onSubmit={submit}>
          {signingUp && <Field label="Tên" name="name" autoComplete="name" maxLength={80} required />}
          <Field label="Email" name="email" type="email" autoComplete="username" required />
          <Field label={signingUp ? 'Mật khẩu, từ 8 ký tự' : 'Mật khẩu'} name="password" type="password" autoComplete={signingUp ? 'new-password' : 'current-password'} minLength={signingUp ? 8 : undefined} maxLength={128} required />
          {problem && <p role="alert" className="text-bad">{problem}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{signingUp ? 'Tạo tài khoản' : 'Đăng nhập'}</Button>
        </form>
        <Button variant="ghost" data-mode className="mt-2 w-full" onClick={() => { setSigningUp(!signingUp); setProblem(''); }}>{signingUp ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</Button>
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
