import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { authClient, saveAccount } from '../lib/auth-client.ts';
import { Button } from './ui/button.tsx';
import { Card } from './ui/card.tsx';
import { Field } from './ui/input.tsx';

/** `expired`: someone was signed in on this device; their work is still here. */
export function Login({ expired = false }: { expired?: boolean }) {
  const setup = useQuery({ queryKey: ['setup'], queryFn: async (): Promise<{ needed: boolean }> => { const res = await fetch('/api/setup'); if (!res.ok) throw new Error(String(res.status)); return res.json(); } });
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), first = setup.data?.needed ?? false;
  const signIn = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setProblem('');
    try {
      if (first) {
        const res = await fetch('/api/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, email, password }) });
        if (!res.ok) throw new Error('Chưa tạo được tài khoản. Kiểm tra lại email và mật khẩu.');
      }
      const { data, error } = await authClient.signIn.email({ email, password });
      if (error) throw new Error(error.status === 401 ? 'Email hoặc mật khẩu chưa đúng.' : error.status === 429 ? 'Thử sai nhiều lần quá. Chờ một phút rồi thử lại.' : error.status === 403 ? 'Tài khoản này đang bị khóa.' : 'Chưa đăng nhập được. Thử lại sau.');
      saveAccount(data.user);
      location.reload(); // starts clean with this account's own data
    } catch (error) {
      setProblem(error instanceof TypeError ? 'Không kết nối được máy chủ. Kiểm tra mạng hoặc Tailscale.' : (error as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center p-4">
      <Card>
        <h1 className="mb-1 text-xl font-semibold">{first ? 'Tạo tài khoản chủ app' : 'Đăng nhập'}</h1>
        {first && <p className="mb-2 text-muted-foreground">Tài khoản đầu tiên giữ toàn bộ nhật ký cũ và được mời người khác.</p>}
        {expired && <p className="mb-2">Phiên đăng nhập đã hết hạn. Bài làm vẫn còn trên máy này.</p>}
        <form className="mt-4 space-y-4" onSubmit={(e) => void signIn(e)}>
          {first && <Field label="Tên" name="name" autoComplete="name" maxLength={80} required />}
          <Field label="Email" name="email" type="email" autoComplete="username" required />
          <Field label={first ? 'Mật khẩu, từ 8 ký tự' : 'Mật khẩu'} name="password" type="password" autoComplete={first ? 'new-password' : 'current-password'} minLength={first ? 8 : undefined} maxLength={128} required />
          {problem && <p role="alert" className="text-bad">{problem}</p>}
          <Button type="submit" className="w-full" disabled={busy || setup.isPending}>{first ? 'Tạo tài khoản' : 'Đăng nhập'}</Button>
        </form>
      </Card>
    </main>
  );
}
