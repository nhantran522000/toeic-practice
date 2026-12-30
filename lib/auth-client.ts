import { createAuthClient } from 'better-auth/client';

export const authClient = createAuthClient();
export interface Account { id: string; email: string; name: string }

/** Kept on the device so the app also starts without a connection. */
export const savedAccount = (): Account | null => JSON.parse(localStorage.getItem('account') ?? 'null');
export const saveAccount = ({ id, email, name }: Account) => localStorage.setItem('account', JSON.stringify({ id, email, name }));
export const forgetAccount = () => localStorage.removeItem('account');
