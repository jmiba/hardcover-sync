export type SyncStage = 'setup' | 'account' | 'library' | 'catalog' | 'scan' | 'plan' | 'apply';
export interface StagePerformance {
  durationMs: number;
  requests: number;
  requestMs: number;
  pacingMs: number;
  retries: number;
}
export interface SyncCounts {
  books: number; notesScanned: number; notesSkipped: number;
  plannedCreates: number; plannedUpdates: number; unchanged: number; conflicts: number;
  created: number; updated: number; reviewsImported: number; dashboardWrites: number;
  catalogHits: number; catalogMisses: number;
}
export interface SyncContext {
  mode: 'preview' | 'manual' | 'poll'; version: string; platform: 'desktop' | 'mobile';
  boundBeforeRun: boolean; reviewImport: boolean; template: 'builtin' | 'markdown' | 'templater';
  refreshCatalog?: boolean;
}
export interface SyncPerformanceReport {
  startedAt: string;
  context: SyncContext;
  outcome: 'success' | 'failed';
  failedStage?: SyncStage;
  totalMs: number;
  stages: Record<SyncStage, StagePerformance>;
  counts: SyncCounts;
}

const STAGES: SyncStage[] = ['setup', 'account', 'library', 'catalog', 'scan', 'plan', 'apply'];

// @lat: [[sync#Performance measurement]]
export class SyncPerformance {
  readonly counts: SyncCounts = { books: 0, notesScanned: 0, notesSkipped: 0,
    plannedCreates: 0, plannedUpdates: 0, unchanged: 0, conflicts: 0,
    created: 0, updated: 0, reviewsImported: 0, dashboardWrites: 0, catalogHits: 0, catalogMisses: 0 };
  private readonly stages = Object.fromEntries(STAGES.map(stage => [stage,
    { durationMs: 0, requests: 0, requestMs: 0, pacingMs: 0, retries: 0 }])) as Record<SyncStage, StagePerformance>;
  private current: SyncStage = 'setup';
  private readonly start: number;
  private since: number;
  private readonly startedAt = new Date().toISOString();
  private readonly context: SyncContext;
  private readonly now: () => number;
  private report?: SyncPerformanceReport;

  constructor(context: SyncContext, now = () => performance.now()) {
    this.context = { ...context }; this.now = now;
    this.start = this.since = now();
  }

  stage(stage: SyncStage): void {
    const time = this.now();
    this.stages[this.current].durationMs += time - this.since;
    this.current = stage; this.since = time;
  }

  async request<T>(send: () => Promise<T>): Promise<T> {
    const stage = this.stages[this.current], start = this.now();
    stage.requests++;
    try { return await send(); }
    finally { stage.requestMs += this.now() - start; }
  }

  async pace(pause: () => Promise<void>): Promise<void> {
    const stage = this.stages[this.current], start = this.now();
    try { await pause(); }
    finally { stage.pacingMs += this.now() - start; }
  }

  retry(): void { this.stages[this.current].retries++; }

  finish(outcome: SyncPerformanceReport['outcome']): SyncPerformanceReport {
    if (!this.report) {
      const time = this.now();
      this.stages[this.current].durationMs += time - this.since;
      this.report = { startedAt: this.startedAt, context: { ...this.context }, outcome,
        ...(outcome === 'failed' && { failedStage: this.current }), totalMs: time - this.start,
        stages: structuredClone(this.stages), counts: { ...this.counts } };
    }
    return structuredClone(this.report);
  }
}

export function formatPerformanceReports(reports: SyncPerformanceReport[]): string {
  if (!reports.length) return 'No measurements yet. Run a sync or preview first.';
  const seconds = (ms: number) => `${(ms / 1000).toFixed(3)}s`;
  return reports.map((report, index) => {
    const { counts, context } = report;
    const requests = Object.values(report.stages).reduce((sum, stage) => sum + stage.requests, 0);
    return [
      `Run ${index + 1}: ${report.startedAt} | ${context.mode} | ${report.outcome}${report.failedStage ? ` (${report.failedStage})` : ''}`,
      `Version ${context.version}, ${context.platform}, account previously bound: ${context.boundBeforeRun}, review import: ${context.reviewImport}, template: ${context.template}`,
      `Total: ${seconds(report.totalMs)} | ${requests} GraphQL attempts`,
      `Books: ${counts.books} | Markdown files scanned: ${counts.notesScanned} | excluded/template files skipped: ${counts.notesSkipped}`,
      `Catalog cache: ${counts.catalogHits} hits, ${counts.catalogMisses} misses | forced refresh: ${context.refreshCatalog === true}`,
      `Plan: ${counts.plannedCreates} creates, ${counts.plannedUpdates} updates, ${counts.unchanged} unchanged, ${counts.conflicts} conflicts`,
      `Applied: ${counts.created} creates, ${counts.updated} updates, ${counts.reviewsImported} reviews, ${counts.dashboardWrites} reading-list writes`,
      'Stage | elapsed | GraphQL attempts | request time | pacing wait | auth retries',
      ...STAGES.map(name => {
        const stage = report.stages[name];
        return `${name} | ${seconds(stage.durationMs)} | ${stage.requests} | ${seconds(stage.requestMs)} | ${seconds(stage.pacingMs)} | ${stage.retries}`;
      })
    ].join('\n');
  }).join('\n\n');
}
