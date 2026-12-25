import { config } from 'dotenv';

config();

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'postgresql://aicompany:aicompany@127.0.0.1:5433/aicompany';
}
