// node scripts/feedback.ts [email] < feedback.txt   Shows the text on the dashboard of an account (can be left out while there is only one).
import fs from 'node:fs';
import { openAccountLog, serverEvent } from '../lib/account-log.ts';

const text = fs.readFileSync(0, 'utf8').trim();
if (!text) throw new Error('write the feedback to standard input');
const log = openAccountLog(process.argv[2]);
log.add([{ ...serverEvent('feedback'), type: 'feedback', text }]);
log.close();
console.log(`saved for ${log.name}`);
