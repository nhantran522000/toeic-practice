import { createAuthClient } from 'better-auth/client';
import { adminClient } from 'better-auth/client/plugins';

export const authClient = createAuthClient({ plugins: [adminClient()] });
export interface Account { id: string; email: string; name: string; role?: string | null }

/** Kept on the device so the app also starts without a connection. */
export const savedAccount = (): Account | null => JSON.parse(localStorage.getItem('account') ?? 'null');
export const saveAccount = ({ id, email, name, role }: Account) => localStorage.setItem('account', JSON.stringify({ id, email, name, role }));
export const forgetAccount = () => localStorage.removeItem('account');
export const isOwner = (account: Account) => account.role === 'admin';
