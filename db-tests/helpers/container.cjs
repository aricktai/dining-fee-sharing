'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

const image = 'postgres:17.11@sha256:ff87138949ad9a46f32ff23bd6852b52ce024a13dffe9b4087be98292cdd3b4f';
const identity = 'dining_phase2d';
const freshIdentity = 'dining_phase2d_fresh';
const password = 'dining-phase2d-synthetic-only';
const dockerEnv = Object.fromEntries(
  ['PATH', 'PATHEXT', 'SystemRoot', 'windir', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP']
    .filter(key => process.env[key] !== undefined)
    .map(key => [key, process.env[key]]),
);
const dockerTarget = process.env.GITHUB_ACTIONS === 'true'
  ? ['--host', 'unix:///var/run/docker.sock'] : ['--context', 'default'];

function docker(args) {
  const result = spawnSync('docker', [...dockerTarget, ...args], { encoding: 'utf8', env: dockerEnv, timeout: 120000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr.trim() || 'Docker command failed');
  return result.stdout.trim();
}

function psqlArgs(id, appName, database) {
  return ['exec', '-i', id, 'env', '-i', 'PATH=/usr/local/bin:/usr/bin:/bin',
    'PGOPTIONS=-c TimeZone=Asia/Taipei -c statement_timeout=15000 -c lock_timeout=10000 -c idle_in_transaction_session_timeout=20000',
    'PGAPPNAME=' + appName, 'PGCLIENTENCODING=UTF8',
    'psql', '-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose',
    '-h', '/var/run/postgresql', '-p', '5432', '-U', identity, '-d', database];
}

async function connect() {
  const provided = process.env.DINING_DB_CONTAINER;
  const marker = provided ? process.env.DINING_DB_INSTANCE : randomUUID();
  assert.match(marker ?? '', /^[a-zA-Z0-9-]{12,80}$/, 'Missing explicit test-instance marker');
  if (provided) assert.match(provided, /^[a-f0-9]{64}$/, 'Expected the full CI service container ID');

  const id = provided || docker(['run', '--rm', '-d', '--network', 'none', '--tmpfs', '/var/lib/postgresql/data',
    '-e', 'POSTGRES_DB=' + identity, '-e', 'POSTGRES_USER=' + identity, '-e', 'POSTGRES_PASSWORD=' + password,
    '-e', 'DINING_DB_INSTANCE=' + marker, image]);
  assert.match(id, /^[a-f0-9]{64}$/);
  const cleanup = () => { if (!provided) docker(['rm', '-f', id]); };

  function client(database) {
    function processFor(appName = 'dining_phase2d') {
      return spawn('docker', [...dockerTarget, ...psqlArgs(id, appName, database)], { env: dockerEnv });
    }
    function query(sql, appName) {
    return new Promise((resolve, reject) => {
      const child = processFor(appName);
      let stdout = '', stderr = '';
      child.stdout.setEncoding('utf8').on('data', value => { stdout += value; });
      child.stderr.setEncoding('utf8').on('data', value => { stderr += value; });
      child.stdin.on('error', () => {}); // A psql rejection is reported through its exit code.
      child.on('error', reject);
      child.on('close', code => resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() }));
      child.stdin.end(sql + '\n');
    });
    }
    async function run(sql, appName) {
      const result = await query(sql, appName);
      assert.equal(result.code, 0, result.stderr);
      return result.stdout;
    }
    return { run, query, processFor };
  }

  const base = client(identity);
  const { run, query } = base;

  try {
    const [info] = JSON.parse(docker(['inspect', id]));
    assert.equal(info.Id, id);
    assert.equal(info.Config.Image, image, 'The container does not use the pinned PostgreSQL image');
    assert.equal(info.HostConfig.Tmpfs?.['/var/lib/postgresql/data'] !== undefined, true, 'Expected disposable tmpfs');
    assert.ok((info.Mounts ?? []).every(mount => mount.Type === 'tmpfs'), 'Persistent mounts are forbidden');
    assert.ok(Object.values(info.NetworkSettings.Ports ?? {}).every(bindings => !bindings?.length),
      'Published PostgreSQL ports are forbidden');
    assert.ok(provided ? !['host','bridge','default'].includes(info.HostConfig.NetworkMode)
      : info.HostConfig.NetworkMode === 'none', 'Expected a private disposable container network');
    for (const entry of ['POSTGRES_DB=' + identity, 'POSTGRES_USER=' + identity,
      'POSTGRES_PASSWORD=' + password, 'DINING_DB_INSTANCE=' + marker]) {
      assert.ok(info.Config.Env.includes(entry), 'Test instance environment does not match');
    }

    const deadline = Date.now() + 30000;
    for (;;) {
      const ready = await query("SELECT current_database() || ':' || current_user || ':' || current_setting('server_version_num') || ':' || current_setting('listen_addresses');");
      if (ready.code === 0 && !ready.stdout.endsWith(':')) {
        assert.equal(ready.stdout.split(':').slice(0,3).join(':'), identity + ':' + identity + ':170011');
        break;
      }
      assert.ok(Date.now() < deadline, 'Test database never became ready: ' + ready.stderr);
      await new Promise(resolve => setTimeout(resolve, 250));
    }

    const pristine = await run(`
      SELECT to_regclass('public.dining_records') IS NULL
        AND to_regclass('public.wallets') IS NULL
        AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','dining_no_grants'))
        AND NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname IN ('auth','research','dining_test'))
        AND (SELECT shobj_description(oid, 'pg_database') IS NULL FROM pg_database WHERE datname=current_database());`);
    assert.equal(pristine, 't', 'The claimed disposable database is not fresh');
    await run("COMMENT ON DATABASE dining_phase2d IS 'dining-phase2d:" + marker + "';");
    const recordedMarker = await run("SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database();");
    assert.equal(recordedMarker, 'dining-phase2d:' + marker);
    async function createFreshCandidateDatabase() {
      assert.equal(await run("SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database();"),
        'dining-phase2d:' + marker);
      await run('CREATE DATABASE ' + freshIdentity + ' TEMPLATE ' + identity + ';');
      await run("COMMENT ON DATABASE " + freshIdentity + " IS 'dining-phase2d:" + marker + ":fresh';");
      const fresh = client(freshIdentity);
      assert.equal(await fresh.run(`SELECT current_database() || ':' || current_user || ':' ||
        current_setting('server_version_num') || ':' || shobj_description(oid,'pg_database')
        FROM pg_database WHERE datname=current_database();`),
        freshIdentity + ':' + identity + ':170011:dining-phase2d:' + marker + ':fresh');
      return fresh;
    }
    return { ...base, createFreshCandidateDatabase, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

module.exports = { connect };
