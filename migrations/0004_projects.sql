-- Projects (#399): each account's named groups of synced designs. A design is in at most one,
-- through designs.project_id (not in its JSON); NULL is unfiled. Deleting a project tombstones
-- its designs and drops its row, so the index's project list is always the whole set.
-- Times are ms. projects.rev counts renames and designs.moves counts moves between projects, so
-- the index's ETag changes with each, as design writes change it through designs.rev.

CREATE TABLE projects (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);

ALTER TABLE designs ADD COLUMN project_id TEXT;
ALTER TABLE designs ADD COLUMN moves INTEGER NOT NULL DEFAULT 0;
