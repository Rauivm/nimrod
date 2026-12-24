import { pool } from '../db/index.js';
import { publishRematchNotices } from '../services/arena/rematchNotices.js';

try {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--publish')) {
    throw Error('Usage: node src/scripts/rematchNotices.js [--publish]');
  }
  console.log(JSON.stringify(await publishRematchNotices({ publish: args[0] === '--publish' })));
} finally {
  await pool.end();
}
