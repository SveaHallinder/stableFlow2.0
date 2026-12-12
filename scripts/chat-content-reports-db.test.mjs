import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const pgConfig = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8' });
const pgBin = process.env.STABLEFLOW_TEST_PG_BIN || pgConfig.stdout?.trim() || '/usr/local/bin';
const available = ['darwin', 'linux'].includes(process.platform) && process.getuid?.() !== 0
  && ['initdb', 'pg_ctl', 'psql'].every((name) => existsSync(join(pgBin, name)));

test('chat content reports: schema RLS and idempotent migration', {
  skip: available ? false : 'Preinstalled local PostgreSQL and a non-root Unix user are required.',
  timeout: 180_000,
}, async () => {
  const directory = await mkdtemp('/tmp/sf-chat-reports-');
  const data = join(directory, 'data');
  const socket = join(directory, 'socket');
  const port = '58497';
  let started = false;
  const command = (name, args, input) => execFileSync(join(pgBin, name), args, {
    encoding: 'utf8', input, timeout: 90_000, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const connection = ['-h', socket, '-p', port, '-U', 'postgres', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1'];
  const sql = (database, input) => command('psql', [...connection, '-d', database], input);
  try {
    await mkdir(socket);
    command('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '--no-locale', '-E', 'UTF8']);
    command('pg_ctl', ['-D', data, '-l', join(directory, 'postgres.log'), '-o', `-k ${socket} -p ${port} -c listen_addresses=''`, '-w', 'start']);
    started = true;
    sql('postgres', 'create role authenticated nologin; create role anon nologin; create role service_role nologin; create database reports_schema;');
    sql('reports_schema', `
      create schema auth;
      create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb, deleted_at timestamptz, banned_until timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
      create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), nullif(current_setting('role', true), 'none'))$$;
      create schema storage;
      create table storage.buckets(id text primary key, name text not null, public boolean default false);
      create table storage.objects(id uuid primary key, bucket_id text, name text, owner uuid, owner_id text, version text, metadata jsonb, updated_at timestamptz);
      alter table storage.objects enable row level security;
    `);
    sql('reports_schema', await readFile(join(root, 'supabase/schema.sql'), 'utf8'));
    sql('reports_schema', 'grant usage on schema public, auth to authenticated, anon; grant select, insert, update, delete on all tables in schema public to authenticated;');
    assert.match(
      sql('reports_schema', await readFile(join(root, 'supabase/tests/chat_content_reports.sql'), 'utf8')),
      /\d+ chat content report checks passed/,
    );

    const migration = await readFile(join(root, 'supabase/migrations/20261212041500_chat_message_content_reports.sql'), 'utf8');
    sql('reports_schema', migration);
    sql('reports_schema', migration);
    assert.match(
      sql('reports_schema', await readFile(join(root, 'supabase/tests/chat_content_reports.sql'), 'utf8')),
      /\d+ chat content report checks passed/,
    );
  } finally {
    if (started) {
      try { command('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']); } catch {}
    }
    await rm(directory, { recursive: true, force: true });
  }
});
