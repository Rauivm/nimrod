import 'dotenv/config';
import { runMigrations, pool } from './index.js';
try { await runMigrations(); } finally { await pool.end(); }
