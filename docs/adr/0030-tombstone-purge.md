# Tombstone purge

Status: accepted. Amends 0029. Issue: #383.

## Context

0029 keeps a deleted design's row as a tombstone so other machines learn about the delete. Nothing removed tombstones, so a deleted design's id and name stayed in D1 forever. A tombstone can only go once every machine has seen it, but the server can't know that: a machine can stay away for any length of time.

## Decision

- **A daily cron purges tombstones older than 30 days** (`TOMBSTONE_DAYS`), every account's at once: `triggers.crons` in `wrangler.jsonc` runs the Worker's `scheduled` handler, which calls `purgeTombstones` (`src/worker/designs.ts`). `migrations/0003_tombstone_purge.sql` indexes `(deleted, updated_at)` for it. Purging on each request was rejected because it would run several times a minute for nothing.
- **The index says where the window starts.** `GET /api/designs` returns `time` and `purgedBefore` (`time` minus 30 days), both on the server's clock. The sync engine stores `time` as `synced` at the end of each full pass.
- **A machine that was away drops what it missed.** When a link's design is missing from the server and the machine's `synced` is before `purgedBefore`, the design was deleted elsewhere and its tombstone has since been purged, so the machine deletes it too. Before #383 it uploaded the design again as new. A design edited here since still uploads as a design of its own, as 0029 does for a tombstone. A missing design on a machine that synced within the window can only mean the server lost it, so that machine uploads it again.
- **The index `ETag` includes the latest `updated_at`.** A purge lowers the row count and the sum of revisions, so these two alone could repeat an earlier `ETag` and hand a stale 304 to a background pull (#337).

## Consequences

- A deleted design's name leaves the database within 31 days.
- Sessions last 90 days unused (0028), so a machine can be away longer than the window and still be signed in when it comes back; the `synced` check is what keeps it from restoring designs deleted elsewhere.
- If the server ever lost designs, a machine away for more than 30 days would delete its copies instead of restoring them. A longer window makes that less likely; 30 days was chosen to keep deleted names for as short a time as is practical.
- Machines without a `synced` time (before #383) count as away: on those machines, a missing linked design that wasn't edited is deleted, not uploaded again.
