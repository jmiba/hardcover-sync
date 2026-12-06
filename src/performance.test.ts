import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HardcoverClient } from './api.ts';
import { formatPerformanceReports, SyncPerformance } from './performance.ts';
import type { SyncContext } from './performance.ts';

const context: SyncContext = { mode: 'preview', version: 'test', platform: 'desktop', boundBeforeRun: false,
  reviewImport: false, template: 'builtin' };
const row = { id: 10, book_id: 20, edition_id: null, edition: null, status_id: 3, rating: null, starred: false,
  first_started_reading_date: null, last_read_date: null, open_reads: [], user_book_reads: [] };
const catalog = { id: 20, title: 'Private title', slug: 'private-title', contributions: [] };

// @lat: [[lat.md/development#Development#Validation#Performance measurement tests]]
void test('first and repeat fetches measure both page types, the terminal page, and actual pacing without changing results', async t => {
  let time = 0;
  t.mock.method(Date, 'now', () => 10000 + time);
  for (const boundBeforeRun of [false, true]) {
    time = 0;
    const metrics = new SyncPerformance({ ...context, boundBeforeRun }, () => time);
    const data = [{ me: [{ id: 7 }] }, { user_books: [row] }, { books: [catalog] }, { user_books: [] }];
    const client = new HardcoverClient(async () => {
      time += 100;
      return { status: 200, json: { data: data.shift() } };
    }, 'secret-token', async ms => { time += ms; }, metrics);
    const result = await client.library();
    assert.equal(result.books[0].title, catalog.title);
    assert.equal(result.userId, 7);
    const report = metrics.finish('success');
    assert.equal(report.totalMs, 3400);
    assert.equal(report.counts.books, 1);
    assert.deepEqual(report.stages.account, { durationMs: 100, requests: 1, requestMs: 100, pacingMs: 0, retries: 0 });
    assert.deepEqual(report.stages.library, { durationMs: 2200, requests: 2, requestMs: 200, pacingMs: 2000, retries: 0 });
    assert.deepEqual(report.stages.catalog, { durationMs: 1100, requests: 1, requestMs: 100, pacingMs: 1000, retries: 0 });
    assert.equal(Object.values(report.stages).reduce((sum, stage) => sum + stage.durationMs, 0), report.totalMs);
    const text = JSON.stringify(report) + formatPerformanceReports([report]);
    assert.doesNotMatch(text, /secret-token|Private title|private-title|userId|book_id/);
    report.counts.books = 999;
    time += 100;
    assert.equal(metrics.finish('success').counts.books, 1);
    assert.equal(metrics.finish('success').totalMs, 3400);
  }
});

void test('OAuth retries count physical attempts and refresh time in the owning stage', async t => {
  let time = 0, tokens = 0;
  t.mock.method(Date, 'now', () => 10000 + time);
  const metrics = new SyncPerformance(context, () => time);
  const data = [{ me: [{ id: 7 }] }, { user_books: [] }];
  let attempts = 0;
  const client = new HardcoverClient(async () => {
    time += 100;
    return ++attempts === 1 ? { status: 401, json: {} } : { status: 200, json: { data: data.shift() } };
  }, async rejected => {
    tokens++;
    if (rejected) time += 200;
    return rejected ? 'replacement' : 'expired';
  }, async ms => { time += ms; }, metrics);
  await client.library();
  const report = metrics.finish('success');
  assert.equal(tokens, 3);
  assert.equal(report.totalMs, 2300);
  assert.deepEqual(report.stages.account, { durationMs: 1200, requests: 2, requestMs: 200, pacingMs: 800, retries: 1 });
  assert.equal(report.stages.library.requests, 1);
  assert.equal(report.counts.books, 0);
});

void test('failed catalog attempts retain partial timings and never look like a completed fetch', async t => {
  let time = 0;
  t.mock.method(Date, 'now', () => 10000 + time);
  const metrics = new SyncPerformance(context, () => time);
  const data = [{ me: [{ id: 7 }] }, { user_books: [row] }];
  const client = new HardcoverClient(async () => {
    time += 100;
    if (!data.length) throw new Error('Private error content');
    return { status: 200, json: { data: data.shift() } };
  }, 'secret', async ms => { time += ms; }, metrics);
  await assert.rejects(client.library());
  const report = metrics.finish('failed');
  assert.equal(report.failedStage, 'catalog');
  assert.equal(report.totalMs, 2300);
  assert.equal(report.stages.catalog.requests, 1);
  assert.equal(report.stages.catalog.requestMs, 100);
  assert.equal(report.counts.books, 0);
  assert.doesNotMatch(JSON.stringify(report), /Private error/);
});
