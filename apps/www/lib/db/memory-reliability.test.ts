import { isMemoryReliableSql } from './memory-reliability';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { type DrizzleSnapshotJSON, generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { readFile } from 'node:fs/promises';

import getRunnabilityScore from '@/lib/utils/get-runnability-score';
import { isMemoryReliable } from '@/lib/utils/memory-reliability';

// Explicit expected classifications, including both sides of each cutoff.
const cases: [string, string, string, boolean][] = [
  ['0.1.2', 'llama.cpp', 'macos', false],
  ['0.1.9', 'llama.cpp', 'macos', false],
  ['0.1.15', 'llama.cpp', 'macos', false],
  ['0.1.16', 'llama.cpp', 'macos', false],
  ['0.1.16+build.1', 'llama.cpp', 'macos', false],
  ['0.1.17', 'llama.cpp', 'macos', true],
  ['0.1.17-rc.1', 'llama.cpp', 'macos', true],
  ['0.1.22', 'llama.cpp', 'macos', true],
  ['0.1.100', 'llama.cpp', 'macos', true],
  ['0.1.9', 'llama.cpp', 'linux', false],
  ['0.1.17', 'llama.cpp', 'linux', false],
  ['0.1.18', 'llama.cpp', 'linux', false],
  ['0.1.19-rc.1', 'llama.cpp', 'linux', false],
  ['0.1.19', 'llama.cpp', 'linux', true],
  ['0.1.19+build.1', 'llama.cpp', 'linux', true],
  ['0.1.22', 'llama.cpp', 'linux', true],
  ['0.1.9', 'mlx', 'macos', true],
  ['0.1.18', 'other', 'windows', false],
  ['0.1.19', 'other', 'windows', true],
  ['0.1.17', 'llama.cpp', 'macOS', true],
  ['0.0.99', 'llama.cpp', 'macos', false],
  ['0.2.0', 'llama.cpp', 'linux', true],
  ['0.10.0', 'llama.cpp', 'linux', true],
  ['1.0.0', 'llama.cpp', 'linux', true],
  ['999999999999999999999.0.0', 'llama.cpp', 'linux', true],
  ['', 'llama.cpp', 'macos', false],
  ['unknown', 'llama.cpp', 'linux', false],
  ['0.1.x', 'llama.cpp', 'linux', false],
  ['0.1.019', 'llama.cpp', 'linux', false],
  ['0.1.19\n', 'llama.cpp', 'linux', false],
];
const input = {
  decodeTpsMean: 20,
  prefillTpsMean: 1000,
  peakRssMb: 512,
  ramGb: 8,
  fileSizeBytes: 100_000_000,
};
const fullScore = 0.45 * 0.6 + 0.25 * 0.6 + 0.3 * (1 - 512 / (8 * 716.8));
const dialect = new PgDialect();
let db: PGlite;
let oldVersionScore: number;

beforeAll(async () => {
  db = new PGlite();
  await db.waitReady;
  const migrationDir = new URL('../../migrations/', import.meta.url);
  // Bootstrap the last committed snapshot: historical migration 0018 attempts
  // to drop a regular view as a materialized view when replayed from scratch.
  const baseline = JSON.parse(
    await readFile(new URL('meta/0045_snapshot.json', migrationDir), 'utf8'),
  ) as DrizzleSnapshotJSON;
  const target = '0046_numeric_harness_versions.sql';
  for (const statement of await generateMigration(generateDrizzleJson({}), baseline)) {
    await db.exec(statement);
  }
  await db.exec(`INSERT INTO models(id, display_name, format, artifact_sha256, file_size_bytes)
    VALUES ('fixture-model', 'Fixture', 'gguf', 'fixture-sha', 100000000)`);
  for (const [index, [version, runtime, os]] of cases.entries()) {
    const id = `case-${index}`;
    await db.query(
      `INSERT INTO devices
      (id, cpu, cpu_cores, gpu, gpu_cores, ram_gb, chip_id, os_name, os_version)
      VALUES ($1, $1, 4, 'fixture', 4, 8, $1, $2, 'fixture')`,
      [id, os],
    );
    await db.query(
      `INSERT INTO runs
      (id, device_id, model_id, bundle_id, schema_version, status, bundle_sha256,
       runtime_name, runtime_version, harness_version, harness_git_sha,
       ttft_p50_ms, ttft_p95_ms, decode_tps_mean, prefill_tps_mean,
       idle_rss_mb, peak_rss_mb, trials_passed, trials_total)
      VALUES ($1, $1, 'fixture-model', $1, '1', 'verified', $1, $2, 'fixture', $3,
        'fixture', 1, 1, 20, 1000, 256, 512, 1, 1)`,
      [id, runtime, version],
    );
    await db.query(
      `INSERT INTO trials
      (id, run_id, trial_index, input_tokens, output_tokens, ttft_ms, total_ms,
       prefill_tps, decode_tps, idle_rss_mb, peak_rss_mb)
      VALUES ($1, $1, 0, 4096, 1024, 1, 1, 1000, 20, 256, 512)`,
      [id],
    );
  }
  await db.exec('REFRESH MATERIALIZED VIEW view__model_stats_by_device');
  const before = await db.query<{ composite_score: number }>(
    "SELECT composite_score FROM view__model_stats_by_device WHERE chip_id = 'case-1'",
  );
  oldVersionScore = Number(before.rows[0].composite_score);
  // Apply the actual generated upgrade, including view recreation with existing rows.
  await db.exec(await readFile(new URL(target, migrationDir), 'utf8'));
}, 30_000);

afterAll(async () => {
  await db?.close();
});

describe('memory reliability and numeric harness versions', () => {
  test('the migration changes the reproduced old-version score', () => {
    expect(oldVersionScore).toBeCloseTo(fullScore, 12);
  });

  for (const [index, [version, runtime, os, reliable]] of cases.entries()) {
    test(`${runtime} / ${os} / ${JSON.stringify(version)}`, async () => {
      expect(isMemoryReliable(version, runtime, os)).toBe(reliable);
      const query = dialect.sqlToQuery(sql`SELECT
        ${isMemoryReliableSql(sql`${version}::text`, sql`${runtime}::text`, sql`${os}::text`)}
        AS reliable`);
      const result = await db.query<{ reliable: boolean }>(query.sql, query.params);
      expect(result.rows[0].reliable).toBe(reliable);

      const expectedScore = reliable ? fullScore : 0.6;
      expect(
        getRunnabilityScore({
          ...input,
          harnessVersion: version,
          runtimeName: runtime,
          osName: os,
        }),
      ).toBeCloseTo(expectedScore, 12);
      const detailed = await db.query<{ composite_score: number; avg_peak_rss_mb: number }>(
        'SELECT composite_score, avg_peak_rss_mb FROM view__model_stats_by_device WHERE chip_id = $1',
        [`case-${index}`],
      );
      expect(detailed.rows).toHaveLength(1);
      expect(Number(detailed.rows[0].composite_score)).toBeCloseTo(expectedScore, 12);
      expect(Number(detailed.rows[0].avg_peak_rss_mb)).toBe(reliable ? 512 : 0);
      const summary = await db.query<{ composite_score: number }>(
        'SELECT composite_score FROM view__model_device_summary WHERE chip_id = $1',
        [`case-${index}`],
      );
      expect(summary.rows).toHaveLength(1);
      expect(Number(summary.rows[0].composite_score)).toBeCloseTo(expectedScore, 12);
    });
  }
});
