#!/usr/bin/env node
/**
 * Local copy of the MarketitNow database (owner request 2026-12-23), the same as BooksAtlas's nightly copy.
 *
 * Reads every MarketitNow table through the Supabase API (read-only; nothing in the live database changes) and writes
 *   <out>/<date-time>/tables/<table>.json   every row, as JSON
 *   <out>/<date-time>/auth_users.json       the sign-in accounts (e-mail, phone, dates, metadata; no passwords:
 *                                           Supabase never hands those out, so restored users reset their password)
 *   <out>/<date-time>/restore-data.sql      every row, to load after supabase/migrations into a new project
 *   <out>/<date-time>/manifest.json         row counts and when the copy was made
 * With --files it also copies every storage bucket (listing photos, category photos, message media, shipping labels,
 * business documents) to <out>/files/<bucket>, fetching only files that are new or changed since the last copy.
 *
 * Only tables that supabase/migrations creates are copied, so a restore never meets a table it does not know.
 * PostGIS's own tables come back with the extension; views are rebuilt by the migrations.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in apps/web/.env.local (or the
 * environment). The copy holds personal data (names, phone numbers, addresses, messages, documents): it is written
 * outside the repository and must stay private.
 *
 *   node scripts/backup-database.mjs                 tables only, to C:\projects\marketitnow-backups
 *   node scripts/backup-database.mjs --files         tables and stored files
 *   node scripts/backup-database.mjs --out D:\backup
 *
 * Restore: create a Supabase project, run the migrations (supabase db push), then
 *   psql "<connection string>" -f restore-data.sql
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

function env(name) {
  if (process.env[name]) return process.env[name].trim();
  for (const file of [join(root, 'apps/web/.env.local'), join(root, '.env.local')]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
    const value = line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') : '';
    if (value) return value;
  }
  return '';
}

const url = (env('SUPABASE_URL') || env('NEXT_PUBLIC_SUPABASE_URL')).replace(/\/+$/, '');
const key = env('SUPABASE_SERVICE_ROLE_KEY');
if (!url || !key) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed. Put them in apps/web/.env.local (never in a chat or a commit) and run this again.');
  process.exit(1);
}
const headers = { apikey: key, authorization: `Bearer ${key}` };
const PAGE = 500;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, init = {}, attempt = 1) {
  const res = await fetch(`${url}${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(120_000) }).catch((e) => ({ ok: false, status: 0, statusText: e.message, text: async () => '' }));
  if (res.ok) return res;
  // Gentle with a busy database: wait and try again a few times.
  if (attempt < 4 && (res.status === 0 || res.status >= 500 || res.status === 429)) { await pause(5_000 * attempt); return api(path, init, attempt + 1); }
  throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${res.statusText} ${(await res.text()).slice(0, 200)}`);
}

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, (c) => (c === 'T' ? '_' : ''));
const base = resolve(option('--out') ?? (existsSync('C:/projects') ? 'C:/projects/marketitnow-backups' : join(root, '..', 'marketitnow-backups')));
const dir = join(base, stamp);
mkdirSync(join(dir, 'tables'), { recursive: true });

// The tables the migrations create; anything else in the project (PostGIS, other apps) is not MarketitNow's.
const migrations = readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()
  .map((f) => readFileSync(join(root, 'supabase/migrations', f), 'utf8')).join('\n').toLowerCase();
const created = (name) => new RegExp(`create table (if not exists )?(public\\.)?"?${name}"?[ (]`).test(migrations);

// The tables and their primary keys, from the API's own description of the database.
const spec = await (await api('/rest/v1/', { headers: { accept: 'application/openapi+json' } })).json();
const tables = Object.entries(spec.definitions ?? {})
  .filter(([name]) => /^[a-z0-9_]+$/.test(name) && created(name))
  .map(([name, def]) => ({ name, columns: Object.keys(def.properties ?? {}), keys: Object.entries(def.properties ?? {}).filter(([, p]) => String(p.description ?? '').includes('<pk/>')).map(([c]) => c) }))
  .sort((a, b) => a.name.localeCompare(b.name));
if (!tables.length) { console.error('No MarketitNow tables were found. Is the service key for the right project?'); process.exit(1); }
const skipped = Object.keys(spec.definitions ?? {}).filter((n) => !tables.some((t) => t.name === n));

// Auto-numbered columns: their counters continue after the restored rows.
const IDENTITY = { audit_logs: 'id', listing_events: 'id', outbox_events: 'id', phone_verification_sends: 'id', profiles: 'account_number', rate_limit_events: 'id' };

const manifest = { madeAt: new Date().toISOString(), project: new URL(url).hostname.split('.')[0], tables: {}, notCopied: skipped };
const sqlParts = [
  '-- MarketitNow data copy, made ' + manifest.madeAt + '.',
  '-- Load into a Supabase project whose schema was made by supabase/migrations (supabase db push):',
  '--   psql "<connection string>" -f restore-data.sql',
  '-- Needs a superuser connection (links between tables are switched off while the rows go in). Profiles point at',
  '-- sign-in accounts: recreate those from auth_users.json (each user then sets a new password).',
  'begin;',
  'set local session_replication_role = replica;',
];
const dollar = (text) => { let tag = '$copy$'; for (let i = 0; text.includes(tag); i += 1) tag = `$copy${i}$`; return `${tag}${text}${tag}`; };

for (const t of tables) {
  const order = (t.keys.length ? t.keys : t.columns.slice(0, 1)).map((k) => `${k}.asc`).join(',');
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const res = await api(`/rest/v1/${t.name}?select=*&order=${order}`, { headers: { range: `${from}-${from + PAGE - 1}`, 'range-unit': 'items' } });
    const page = await res.json();
    rows.push(...page);
    if (page.length < PAGE) break;
    await pause(150);
  }
  writeFileSync(join(dir, 'tables', `${t.name}.json`), JSON.stringify(rows));
  manifest.tables[t.name] = rows.length;
  console.log(`${t.name}: ${rows.length} rows`);
  const list = t.columns.map((c) => `"${c}"`).join(', ');
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map((r) => Object.fromEntries(t.columns.map((c) => [c, r[c] ?? null])));
    sqlParts.push(`insert into public.${t.name} (${list}) overriding system value select ${list} from json_populate_recordset(null::public.${t.name}, ${dollar(JSON.stringify(chunk))}) on conflict do nothing;`);
  }
  if (IDENTITY[t.name]) sqlParts.push(`select setval(pg_get_serial_sequence('public.${t.name}', '${IDENTITY[t.name]}'), coalesce((select max(${IDENTITY[t.name]}) from public.${t.name}), 0) + 1, false);`);
}
sqlParts.push('set local session_replication_role = origin;', 'commit;', '');
writeFileSync(join(dir, 'restore-data.sql'), sqlParts.join('\n'));

// Sign-in accounts, through the admin API (no passwords are ever returned).
const users = [];
for (let page = 1; ; page += 1) {
  const body = await (await api(`/auth/v1/admin/users?page=${page}&per_page=500`)).json();
  const list = body.users ?? [];
  users.push(...list);
  if (list.length < 500) break;
}
writeFileSync(join(dir, 'auth_users.json'), JSON.stringify(users));
manifest.authUsers = users.length;
console.log(`auth users: ${users.length}`);

if (flag('--files')) {
  // Stored files, kept in one folder per bucket and brought up to date on each run.
  const buckets = await (await api('/storage/v1/bucket')).json();
  manifest.files = {};
  for (const { name: bucket } of buckets) {
    const filesDir = join(base, 'files', bucket);
    let fetched = 0, kept = 0, bytes = 0;
    const walk = async (prefix) => {
      for (let offset = 0; ; offset += 1000) {
        const list = await (await api(`/storage/v1/object/list/${bucket}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }) })).json();
        for (const item of list) {
          const path = prefix ? `${prefix}/${item.name}` : item.name;
          if (!item.id) { await walk(path); continue; } // a folder
          const size = Number(item.metadata?.size ?? -1);
          const target = join(filesDir, ...path.split('/'));
          if (existsSync(target) && statSync(target).size === size) { kept += 1; continue; }
          const res = await api(`/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`);
          const buf = Buffer.from(await res.arrayBuffer());
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, buf);
          fetched += 1; bytes += buf.length;
          if (fetched % 200 === 0) console.log(`${bucket}: ${fetched} fetched (${Math.round(bytes / 1e6)} MB), ${kept} already here`);
        }
        if (list.length < 1000) break;
      }
    };
    await walk('');
    manifest.files[bucket] = { fetched, alreadyHere: kept, fetchedMegabytes: Math.round(bytes / 1e6) };
    console.log(`${bucket}: ${fetched} fetched (${Math.round(bytes / 1e6)} MB), ${kept} already up to date`);
  }
}

writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`\nCopy written to ${dir}`);
