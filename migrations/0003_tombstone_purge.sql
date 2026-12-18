-- Tombstone purge (#383): the daily cron drops tombstones older than 30 days across every
-- account, so it looks them up by deleted and age rather than scanning the table.

CREATE INDEX designs_tombstones ON designs (deleted, updated_at);
