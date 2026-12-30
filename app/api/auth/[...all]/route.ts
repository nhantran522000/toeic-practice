import { accounts } from '../../../../lib/auth.ts';

export const dynamic = 'force-dynamic';
const handle = async (request: Request) => (await accounts()).auth.handler(request);
export { handle as GET, handle as POST };
