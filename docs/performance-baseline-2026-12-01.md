# Sync performance baseline — 1 December 2026

These measurements preceded catalog caching. Three unchanged syncs of 355 books took a median 10.267 seconds; catalog batches accounted for a median 5.351 seconds. See the [subsequent cache benchmark](performance-catalog-cache-2026-12-01.md) for the implemented optimization and measured improvement.

## Environment and method

Measurements used the existing connected `.dev-vault` on macOS, Obsidian 1.15.1, and a development build based on 0.3.1 with the new performance instrumentation. Review import was enabled and the selected template engine was Templater. The vault was already account-bound and contained existing synced notes. This was not a fresh-vault creation benchmark.

One preview after reloading the development vault was followed by one normal sync that updated a single note, then three unchanged normal syncs. All five runs succeeded, with no authorization retries or conflicts. Each run fetched 355 books, scanned 355 Markdown files, and skipped the selected template. The three unchanged runs applied no book, review, or reading-list writes; they still executed the normal state-save path.

Only the development vault was changed. Credentials stayed in Obsidian, requests used the plugin's existing authenticated connection, and reports contained no account IDs, book IDs, titles, note paths, note content, or secrets. No reports were uploaded.

## Results

The table gives elapsed seconds from the local performance report. The initial preview and single-update run are context samples; only the last three runs contribute to repeat medians.

| Run started (Europe/Berlin) | Operation | Total | Account | Library | Catalog | Scan | Plan | Apply |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 18:24:44 | Preview; one planned update | 10.280 | 0.547 | 4.214 | 5.310 | 0.083 | 0.126 | 0.000 |
| 18:25:39 | Sync; one applied update | 10.293 | 0.159 | 4.597 | 5.338 | 0.059 | 0.126 | 0.015 |
| 18:25:56 | Unchanged repeat 1 | 10.256 | 0.249 | 4.469 | 5.351 | 0.058 | 0.124 | 0.004 |
| 18:26:19 | Unchanged repeat 2 | 10.269 | 0.216 | 4.521 | 5.345 | 0.057 | 0.124 | 0.006 |
| 18:26:38 | Unchanged repeat 3 | 10.267 | 0.203 | 4.502 | 5.392 | 0.041 | 0.125 | 0.004 |
| Median of unchanged repeats | | **10.267** | **0.216** | **4.502** | **5.351** | **0.057** | **0.124** | **0.004** |

Each run made **10 GraphQL attempts**: one account lookup, four populated library pages plus the terminal empty page, and four catalog batches. Individual column medians need not sum to the median total. Values are rounded to milliseconds in the report.

## Request time and pacing

The breakdown separates time in the HTTP wrapper from time deliberately waiting between GraphQL attempts. Both are already included in stage elapsed time.

| Unchanged run | Account request time | Library request time | Catalog request time | Library pacing | Catalog pacing | Total pacing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0.248 | 1.129 | 1.915 | 3.338 | 3.433 | 6.771 |
| 2 | 0.216 | 0.980 | 1.748 | 3.540 | 3.592 | 7.132 |
| 3 | 0.203 | 0.927 | 1.725 | 3.575 | 3.665 | 7.240 |

Median pacing was 7.132 seconds, about 69% of the median total. The current implementation paces consecutive request starts by 1.1 seconds. Stage attribution follows the interleaved library/catalog order. Removing catalog calls shifts some pacing into library fetching, so the 5.351-second catalog median is not a guaranteed time saving.

## Next experiment

Prototype a catalog cache with an explicit refresh while continuing to retrieve the complete account's reading records on every sync. With a populated cache and no missing catalog entries, this library would require six GraphQL attempts rather than ten. That is a request-count hypothesis to validate against the same three-repeat procedure, not a measured optimized runtime.

Retain an uncached/full refresh comparison, define catalog freshness and invalidation, and test missing entries, changed catalog records, and interrupted runs before shipping. Keep status, ratings, progress, dates, and reviews outside this cache. Caching must not change matching, rendering, or full-snapshot validation.

Incremental library fetching could reduce more requests but needs stronger correctness evidence for progress-only edits, rereads, cleared values, removals, catalog-only corrections, timestamps, account isolation, and checkpoint recovery. Those requirements remain in [the development plan](design.md#1-optimize-repeat-sync-from-measured-costs).

## Limits

This is one real library on one desktop and an already populated development vault, with likely warm filesystem caches. Fresh-vault creation, Templater creation cost, a much larger personal vault, mobile storage, and a live token refresh were not measured. The baseline supports choosing the next prototype; it does not establish a universal speedup or a safe incremental change feed.

See [the measurement procedure](development.md#measuring-sync-performance) to reproduce the experiment. Synthetic tests validate counting and failure behavior separately from these live timings.
