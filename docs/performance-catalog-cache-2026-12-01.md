# Catalog cache benchmark — 1 December 2026

Persistent catalog caching reduced the median unchanged sync of 355 books from 10.267 to 5.862 seconds: 4.405 seconds saved, or 42.9% less elapsed time. GraphQL attempts fell from ten to six, with no catalog requests on warm repeats.

## Method

The benchmark used the same macOS development vault, Obsidian 1.15.1, 355-book Hardcover library, review-import setting, and Templater configuration as the [uncached baseline](performance-baseline-2026-12-01.md). This is an unreleased development build based on 0.3.1 with performance instrumentation and catalog caching.

After loading the cache implementation, Refresh catalog and sync fetched all catalog batches and saved 355 entries. Three ordinary syncs reused that cache. A second forced refresh then tested that a populated cache could still be bypassed. All five runs succeeded, reported 355 unchanged books, scanned 355 Markdown files, skipped one template, and applied no note, review, or reading-list writes. There were no conflicts or authorization retries.

The full-refresh controls took 10.393 and 10.290 seconds, close to the earlier 10.267-second uncached median. This supports attributing the improvement to eliminating catalog requests rather than a generally faster API response during the second experiment. Individual network timings can still vary.

## Elapsed times

Elapsed seconds are copied from the local performance report. Only the three ordinary warm runs contribute to the cached median.

| Started (Europe/Berlin) | Operation | Total | Account | Library | Catalog | Scan | Plan | Apply |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 18:40:36 | Forced refresh; populate cache | 10.393 | 0.617 | 4.154 | 5.398 | 0.090 | 0.124 | 0.009 |
| 18:43:19 | Warm repeat 1 | 5.942 | 0.317 | 5.402 | 0.006 | 0.082 | 0.127 | 0.007 |
| 18:43:37 | Warm repeat 2 | 5.858 | 0.412 | 5.254 | 0.005 | 0.055 | 0.126 | 0.007 |
| 18:44:06 | Warm repeat 3 | 5.862 | 0.372 | 5.279 | 0.007 | 0.077 | 0.121 | 0.006 |
| 18:45:05 | Forced refresh with populated cache | 10.290 | 0.362 | 4.008 | 5.707 | 0.083 | 0.123 | 0.007 |
| Median of warm repeats | | **5.862** | **0.372** | **5.279** | **0.006** | **0.077** | **0.126** | **0.007** |

Individual column medians need not sum to the median total. Reported values are rounded to milliseconds.

## Requests, cache hits, and pacing

Warm runs kept the account lookup and all five library requests, including the final empty page. Every book's catalog data came from a valid cache entry; no catalog batch was requested. Personal reading records and opted-in reviews were still fetched fresh.

| Operation | GraphQL attempts | Catalog attempts | Cache hits | Cache misses | Library pacing | Catalog pacing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial forced refresh | 10 | 4 | 0 | 355 | 3.129 | 3.635 |
| Warm repeat 1 | 6 | 0 | 355 | 0 | 4.342 | 0.000 |
| Warm repeat 2 | 6 | 0 | 355 | 0 | 4.278 | 0.000 |
| Warm repeat 3 | 6 | 0 | 355 | 0 | 4.404 | 0.000 |
| Forced refresh with populated cache | 10 | 4 | 0 | 355 | 3.068 | 3.629 |

The 1.1-second pacing between request starts is unchanged. Library elapsed time increased because some pacing previously attributed to interleaved catalog requests now falls within library fetching. The measured total improvement is 4.405 seconds, rather than the entire earlier 5.351-second catalog median.

## Cache behavior and validation

The cache is versioned, associated with the authenticated account, and persisted in plugin data only after successful apply. It stores normalized catalog fields, not personal reading records. Each entry expires seven days after fetching; cache hits do not extend expiry. Missing, invalid, expired, future-dated, incompatible-schema, or other-account entries are fetched again. Successful snapshots prune books no longer present in the complete library.

Refresh catalog and sync bypasses all entries and updates notes through the existing preservation rules. Previews and failed runs retain the previous cache. Automated comparisons check cached and uncached output equality, fresh status/progress/ratings/dates/reviews, catalog corrections through refresh, pruning, expiry, corrupt entries, and failed fetch/apply/save behavior.

A live preview after reloading Obsidian at 18:46:08 reused all 355 persisted entries, made six GraphQL attempts with no catalog requests, and completed in 5.967 seconds. It reported 355 unchanged books and no applied writes. This persistence check is separate from the three normal sync samples used for the cached median.

## Limits

This is one real library on a desktop with an already populated local vault. It does not measure fresh-vault creation, new-book Templater execution, a much larger Markdown vault, or mobile storage. Cache misses and forced refreshes retain the cost of catalog fetching. Corrected shared catalog metadata may remain cached until expiry or explicit refresh.

The remaining warm-run cost is primarily complete library fetching and request pacing. Further network optimization would require separately validating incremental-fetch completeness; no incremental library query is implemented.
