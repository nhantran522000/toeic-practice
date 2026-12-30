import { createAuthClient } from 'better-auth/client';

export const authClient = createAuthClient();
export interface Account { id: string; email: string; name: string }

/** Kept on the device so the app also starts without a connection. */
export const savedAccount = (): Account | null => JSON.parse(localStorage.getItem('account') ?? 'null');
export const saveAccount = ({ id, email, name }: Account) => localStorage.setItem('account', JSON.stringify({ id, email, name }));
export const forgetAccount = () => localStorage.removeItem('account');

export async function providers(): Promise<{ google: boolean }> {
  const res = await fetch('/api/providers');
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
/** What Google sends back in the address when it did not work. */
export function googleProblem() {
  const error = new URLSearchParams(location.search).get('error');
  if (!error) return '';
  if (/not.linked/.test(error)) return 'Email này đã có tài khoản dùng mật khẩu. Đăng nhập bằng mật khẩu, rồi vào Cài đặt để nối Google.';
  if (/email/.test(error)) return 'Hãy chọn tài khoản Google có cùng email với tài khoản này.';
  return 'Chưa đăng nhập được bằng Google. Thử lại nhé.';
}
