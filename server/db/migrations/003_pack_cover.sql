-- One-zip uploads: what the pack scanner found, and the state of the card cover (poster + short looping video).
ALTER TABLE assets ADD COLUMN cover_video_key TEXT;
ALTER TABLE assets ADD COLUMN cover_status TEXT;
ALTER TABLE assets ADD COLUMN cover_note TEXT;
ALTER TABLE assets ADD COLUMN pack_report TEXT;
