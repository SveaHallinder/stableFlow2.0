#!/usr/bin/env node
/**
 * Expo web export with publish-host env aliases.
 *
 * Cursor/Node hosts cannot bind EXPO_PUBLIC_* via app secrets (reserved prefix).
 * Accept SUPABASE_URL / SUPABASE_ANON_KEY and map them into the Expo public vars
 * that Metro inlines at export time. Existing EXPO_PUBLIC_* values still win.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const expoCli = require.resolve('expo/bin/cli');
const DEFAULT_SUPABASE_URL = 'https://zbcghmpjslasnxqcodqa.supabase.co';

const supabaseUrl = (
  process.env.EXPO_PUBLIC_SUPABASE_URL
  || process.env.SUPABASE_URL
  || DEFAULT_SUPABASE_URL
).trim();

let supabaseAnonKey = (
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
  || process.env.SUPABASE_ANON_KEY
  || ''
).trim();

if (!supabaseAnonKey) {
  // Allow export without a key so publish hosts can build first and inject
  // SUPABASE_ANON_KEY at `npm start` via serve-web runtime config.
  console.warn(
    '[build:web] Saknar EXPO_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_ANON_KEY — '
    + 'exporterar med platshållare. Sätt SUPABASE_ANON_KEY för riktig inloggning.',
  );
  supabaseAnonKey = 'missing-anon-key';
}

const env = {
  ...process.env,
  EXPO_PUBLIC_SUPABASE_URL: supabaseUrl,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: supabaseAnonKey,
  EXPO_PUBLIC_QA_DEMO_MODE: process.env.EXPO_PUBLIC_QA_DEMO_MODE ?? '0',
};

const result = spawnSync(
  process.execPath,
  [expoCli, 'export', '--platform', 'web'],
  { stdio: 'inherit', env },
);

process.exit(result.status ?? 1);
