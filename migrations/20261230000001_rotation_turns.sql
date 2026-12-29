-- Where each rotation version picks up the turn order: the person for shift n is
-- participants[(n + offset) mod count]. Existing versions keep 0, so nothing already served or
-- planned changes.
ALTER TABLE schedule_versions
    ADD COLUMN primary_offset   integer NOT NULL DEFAULT 0 CHECK (primary_offset >= 0),
    ADD COLUMN secondary_offset integer NOT NULL DEFAULT 0 CHECK (secondary_offset >= 0);
