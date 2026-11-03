-- Link Firebase identities to the existing Professor UI accounts without
-- moving passwords, roles, purchases or entitlements into Firebase.
ALTER TABLE users ADD COLUMN firebase_uid TEXT;
CREATE UNIQUE INDEX idx_users_firebase_uid ON users(firebase_uid) WHERE firebase_uid IS NOT NULL;
