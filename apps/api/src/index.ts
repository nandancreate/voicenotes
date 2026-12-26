import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { getJwtSecret } from './middleware/auth.js';

// The API workspace runs with cwd = apps/api; load the monorepo-root .env.
loadEnv({
  path: path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../.env',
  ),
});

const port = Number(process.env.PORT || 4000);
const mongoUri = process.env.MONGODB_URI;

async function start() {
  // Fail fast when a production/development secret is missing.
  getJwtSecret();

  if (mongoUri) {
    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB');
  } else {
    console.warn('MONGODB_URI is not set; database routes will fail until configured.');
  }

  const app = createApp();
  app.listen(port, () => {
    console.log(`VoiceNotes API listening on http://localhost:${port}`);
  });
}

start().catch((err: unknown) => {
  console.error('Failed to start API:', err);
  process.exit(1);
});
