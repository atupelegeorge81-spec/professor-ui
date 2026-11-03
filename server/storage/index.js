'use strict';
const { LocalStorage, StorageError } = require('./local');

/** Storage interface (both drivers): put(key,data,{contentType}) get(key) getStream(key) exists(key) delete(key) getSignedUrl(key,{expiresIn,filename}) health()
 *  Keys start with `private/` (code files, never public) or `public/` (previews, covers). */
function create(config, db) {
  const s = config.storage;
  if (s.driver === 'local') return new LocalStorage({ root: s.localDir, secret: config.secret, appUrl: config.appUrl });
  if (s.driver === 's3') { const { S3Storage } = require('./s3'); return new S3Storage(s.s3); }
  if (s.driver === 'postgres') { const { PostgresStorage } = require('./postgres'); return new PostgresStorage({ db, secret: config.secret, appUrl: config.appUrl }); }
  throw new Error(`Unknown STORAGE_DRIVER "${s.driver}". Use local, postgres or s3.`);
}
module.exports = { create, StorageError };
