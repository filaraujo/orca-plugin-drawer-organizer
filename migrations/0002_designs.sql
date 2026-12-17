-- Design sync (#322): each account's designs, the index and the JSON in one row.
-- A deleted design keeps its row as a tombstone (text NULL, deleted 1) so other
-- machines learn about the delete; it can't be written again. rev counts writes,
-- and an edit must name the rev it was based on. modified is the editing
-- machine's time, used to pick the newer copy in a conflict. Times are ms.

CREATE TABLE designs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  rev INTEGER NOT NULL,
  modified INTEGER NOT NULL,
  text TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
