// Numbered schema steps. Each step runs once, in order, inside a transaction.
// To change the database later: ADD a new step at the end. Never edit or remove an old one,
// because existing databases have already run it.

export type Migration = { id: number; name: string; sql: string };

export const migrations: Migration[] = [
  {
    id: 1,
    name: "core tables",
    sql: `
    -- Everyone: renters, owners and our admins. One row per phone number.
    CREATE TABLE users (
      id             INTEGER PRIMARY KEY,
      phone          TEXT NOT NULL UNIQUE,           -- +91XXXXXXXXXX
      name           TEXT,
      language       TEXT NOT NULL DEFAULT 'en',      -- en, hi, kn, ta, te, mr
      role           TEXT NOT NULL DEFAULT 'renter' CHECK (role IN ('renter','owner')),
      admin_role     TEXT CHECK (admin_role IN ('moderator','operations','super_admin')),
      owner_verified INTEGER NOT NULL DEFAULT 0,
      blocked        INTEGER NOT NULL DEFAULT 0,
      consent_at     TEXT,                            -- when they accepted terms + privacy notice
      created_at     TEXT NOT NULL,
      last_login_at  TEXT
    );

    -- Logged-in browsers. We store only a hash of the cookie token.
    CREATE TABLE sessions (
      id          INTEGER PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash  TEXT NOT NULL UNIQUE,
      user_agent  TEXT,
      created_at  TEXT NOT NULL,
      expires_at  TEXT NOT NULL
    );
    CREATE INDEX idx_sessions_user ON sessions(user_id);

    -- One-time login codes. Only a hash of the code is stored.
    CREATE TABLE otp_codes (
      id           INTEGER PRIMARY KEY,
      phone        TEXT NOT NULL,
      code_hash    TEXT NOT NULL,
      attempts     INTEGER NOT NULL DEFAULT 0,
      ip           TEXT,
      created_at   TEXT NOT NULL,
      expires_at   TEXT NOT NULL,
      consumed_at  TEXT
    );
    CREATE INDEX idx_otp_phone ON otp_codes(phone, created_at);

    -- Neighbourhoods we search by. "landmarks" holds extra words like "Manyata Tech Park".
    CREATE TABLE localities (
      id         INTEGER PRIMARY KEY,
      city       TEXT NOT NULL,
      name       TEXT NOT NULL,
      slug       TEXT NOT NULL UNIQUE,
      lat        REAL NOT NULL,
      lng        REAL NOT NULL,
      landmarks  TEXT NOT NULL DEFAULT ''
    );

    -- One home for rent. Money is whole rupees (integers).
    CREATE TABLE listings (
      id                INTEGER PRIMARY KEY,
      owner_id          INTEGER NOT NULL REFERENCES users(id),
      locality_id       INTEGER REFERENCES localities(id),
      title             TEXT NOT NULL,
      description       TEXT NOT NULL DEFAULT '',
      property_type     TEXT NOT NULL DEFAULT 'apartment'
                        CHECK (property_type IN ('apartment','independent_house','builder_floor','villa')),
      bhk               INTEGER NOT NULL CHECK (bhk BETWEEN 0 AND 6),   -- 0 means 1 RK
      bathrooms         INTEGER NOT NULL DEFAULT 1,
      rent              INTEGER NOT NULL CHECK (rent >= 0),
      deposit           INTEGER NOT NULL DEFAULT 0 CHECK (deposit >= 0),
      maintenance       INTEGER NOT NULL DEFAULT 0 CHECK (maintenance >= 0),
      area_sqft         INTEGER,
      floor             INTEGER,
      total_floors      INTEGER,
      furnishing        TEXT NOT NULL DEFAULT 'unfurnished'
                        CHECK (furnishing IN ('unfurnished','semi','full')),
      available_from    TEXT,                        -- YYYY-MM-DD
      tenant_prefs      TEXT NOT NULL DEFAULT '[]',  -- JSON: family, bachelor_men, bachelor_women, company
      pets_allowed      INTEGER NOT NULL DEFAULT 0,
      amenities         TEXT NOT NULL DEFAULT '[]',  -- JSON list of amenity keys
      address_line      TEXT,                        -- exact address: never sent to renters before a confirmed visit
      lat               REAL,                        -- exact point (private)
      lng               REAL,
      blur_lat          REAL,                        -- approximate point shown publicly
      blur_lng          REAL,
      status            TEXT NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft','pending_review','live','paused','rented','expired','rejected')),
      verified_tour     INTEGER NOT NULL DEFAULT 0,
      tour_captured_at  TEXT,
      last_confirmed_at TEXT,                        -- owner last said "still available"
      created_at        TEXT NOT NULL,
      updated_at        TEXT NOT NULL,
      published_at      TEXT
    );
    CREATE INDEX idx_listings_status ON listings(status, locality_id);
    CREATE INDEX idx_listings_owner ON listings(owner_id);

    -- Every status change of a listing, for history and audits.
    CREATE TABLE listing_status_history (
      id           INTEGER PRIMARY KEY,
      listing_id   INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      from_status  TEXT,
      to_status    TEXT NOT NULL,
      by_user_id   INTEGER REFERENCES users(id),
      note         TEXT,
      at           TEXT NOT NULL
    );

    -- Every captured file, with its capture proof (time, GPS, device, in-app flag).
    CREATE TABLE media (
      id             INTEGER PRIMARY KEY,
      listing_id     INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      kind           TEXT NOT NULL CHECK (kind IN ('video','photo','spin_frame','panorama','splat')),
      room_label     TEXT,
      storage_key    TEXT NOT NULL,
      mime           TEXT,
      bytes          INTEGER,
      width          INTEGER,
      height         INTEGER,
      captured_at    TEXT,
      gps_lat        REAL,
      gps_lng        REAL,
      gps_accuracy_m REAL,
      device         TEXT,
      in_app         INTEGER NOT NULL DEFAULT 0,
      quality_score  REAL,
      phash          TEXT,
      status         TEXT NOT NULL DEFAULT 'uploading',
      created_at     TEXT NOT NULL
    );
    CREATE INDEX idx_media_listing ON media(listing_id);
    CREATE INDEX idx_media_phash ON media(phash);

    -- One tour per listing version.
    CREATE TABLE tours (
      id            INTEGER PRIMARY KEY,
      listing_id    INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      version       INTEGER NOT NULL DEFAULT 1,
      type          TEXT NOT NULL DEFAULT '360' CHECK (type IN ('360','3d')),
      status        TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','processing','ready','published','failed')),
      published_at  TEXT,
      created_at    TEXT NOT NULL
    );

    -- One room in a tour.
    CREATE TABLE scenes (
      id           INTEGER PRIMARY KEY,
      tour_id      INTEGER NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
      media_id     INTEGER REFERENCES media(id),
      room_name    TEXT NOT NULL,
      kind         TEXT NOT NULL DEFAULT 'panorama' CHECK (kind IN ('panorama','photo_set')),
      sort_order   INTEGER NOT NULL DEFAULT 0,
      initial_yaw  REAL NOT NULL DEFAULT 0,
      hidden       INTEGER NOT NULL DEFAULT 0
    );

    -- A link from one room to another inside a tour.
    CREATE TABLE hotspots (
      id               INTEGER PRIMARY KEY,
      scene_id         INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
      target_scene_id  INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
      yaw              REAL NOT NULL,
      pitch            REAL NOT NULL DEFAULT 0,
      label            TEXT
    );

    -- The room layout sketch, stored as JSON.
    CREATE TABLE floor_plans (
      id          INTEGER PRIMARY KEY,
      listing_id  INTEGER NOT NULL UNIQUE REFERENCES listings(id) ON DELETE CASCADE,
      data_json   TEXT NOT NULL DEFAULT '{}',
      updated_at  TEXT NOT NULL
    );

    -- Owner visit slots: weekly windows plus one-off extra or blocked dates.
    CREATE TABLE availability (
      id          INTEGER PRIMARY KEY,
      listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('weekly','extra','blocked')),
      weekday     INTEGER CHECK (weekday BETWEEN 0 AND 6),  -- 0 = Sunday, for weekly
      date        TEXT,                                      -- YYYY-MM-DD, for extra / blocked
      start_time  TEXT NOT NULL,                             -- HH:MM India time
      end_time    TEXT NOT NULL
    );

    -- One visit request.
    CREATE TABLE visits (
      id          INTEGER PRIMARY KEY,
      listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      renter_id   INTEGER NOT NULL REFERENCES users(id),
      slot_start  TEXT NOT NULL,                             -- UTC ISO time
      status      TEXT NOT NULL DEFAULT 'requested'
                  CHECK (status IN ('requested','confirmed','done','no_show','cancelled','declined')),
      note        TEXT,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
    CREATE INDEX idx_visits_listing ON visits(listing_id, slot_start);

    -- One chat thread between a renter and an owner about one listing.
    CREATE TABLE conversations (
      id               INTEGER PRIMARY KEY,
      listing_id       INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      renter_id        INTEGER NOT NULL REFERENCES users(id),
      owner_id         INTEGER NOT NULL REFERENCES users(id),
      last_message_at  TEXT,
      created_at       TEXT NOT NULL,
      UNIQUE (listing_id, renter_id)
    );

    CREATE TABLE messages (
      id               INTEGER PRIMARY KEY,
      conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id        INTEGER NOT NULL REFERENCES users(id),
      body             TEXT NOT NULL,
      read_at          TEXT,
      created_at       TEXT NOT NULL
    );
    CREATE INDEX idx_messages_conv ON messages(conversation_id, created_at);

    -- Shortlist with private notes.
    CREATE TABLE saved_listings (
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      note        TEXT,
      saved_at    TEXT NOT NULL,
      PRIMARY KEY (user_id, listing_id)
    );

    -- Flags from users or from automatic rules.
    CREATE TABLE reports (
      id           INTEGER PRIMARY KEY,
      listing_id   INTEGER REFERENCES listings(id) ON DELETE CASCADE,
      reporter_id  INTEGER REFERENCES users(id),
      source       TEXT NOT NULL CHECK (source IN ('user','rule')),
      reason       TEXT NOT NULL,
      details      TEXT,
      status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
      resolved_by  INTEGER REFERENCES users(id),
      resolved_at  TEXT,
      created_at   TEXT NOT NULL
    );

    -- Background processing work (frame extraction, stitching, blurring...).
    CREATE TABLE jobs (
      id          INTEGER PRIMARY KEY,
      type        TEXT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
      media_id    INTEGER REFERENCES media(id),
      tour_id     INTEGER REFERENCES tours(id),
      payload     TEXT,
      attempts    INTEGER NOT NULL DEFAULT 0,
      error       TEXT,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
    `,
  },
  {
    id: 2,
    name: "listing sources, drafts and imports",
    sql: `
    -- Who made each spreadsheet import, and when they confirmed the owners agreed to be listed.
    CREATE TABLE import_batches (
      id                       INTEGER PRIMARY KEY,
      admin_id                 INTEGER NOT NULL REFERENCES users(id),
      filename                 TEXT,
      rows_total               INTEGER NOT NULL,
      rows_imported            INTEGER NOT NULL,
      permission_confirmed_at  TEXT NOT NULL,
      created_at               TEXT NOT NULL
    );

    -- owner = typed by the owner, paste = filled from a pasted ad, import = added by our team from a spreadsheet.
    ALTER TABLE listings ADD COLUMN source TEXT NOT NULL DEFAULT 'owner';
    ALTER TABLE listings ADD COLUMN import_batch_id INTEGER REFERENCES import_batches(id);
    -- The form step the owner was on, so they come back to the same place.
    ALTER TABLE listings ADD COLUMN draft_step INTEGER NOT NULL DEFAULT 1;
    -- What our team asked the owner to fix when sending a listing back.
    ALTER TABLE listings ADD COLUMN review_note TEXT;
    -- The imported draft has not been checked by its owner yet.
    ALTER TABLE listings ADD COLUMN needs_owner_check INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 3,
    name: "capture and resumable uploads",
    sql: `
    -- Which room a file belongs to, its place in a spin, and its capture proof.
    ALTER TABLE media ADD COLUMN scene_id INTEGER REFERENCES scenes(id) ON DELETE SET NULL;
    ALTER TABLE media ADD COLUMN seq INTEGER;                 -- slice number in a spin, or photo order
    ALTER TABLE media ADD COLUMN heading_deg REAL;            -- direction the phone pointed (spins)
    ALTER TABLE media ADD COLUMN pitch_deg REAL;              -- phone tilt
    ALTER TABLE media ADD COLUMN sha256 TEXT;
    ALTER TABLE media ADD COLUMN proof_distance_m REAL;       -- capture GPS to the listing pin
    ALTER TABLE media ADD COLUMN received_at TEXT;            -- when our server got the whole file
    ALTER TABLE media ADD COLUMN client_id TEXT;              -- id made by the phone, so a retry never makes a second file
    CREATE UNIQUE INDEX idx_media_client ON media(listing_id, client_id);
    CREATE INDEX idx_media_scene ON media(scene_id, seq);

    ALTER TABLE scenes ADD COLUMN room_type TEXT;
    ALTER TABLE scenes ADD COLUMN capture_mode TEXT;          -- spin, photos or video

    ALTER TABLE tours ADD COLUMN capture_mode TEXT;
    ALTER TABLE tours ADD COLUMN finished_at TEXT;            -- owner tapped "Finish"

    -- One resumable upload. Chunks are appended in order; received_bytes is where to continue.
    CREATE TABLE uploads (
      id              TEXT PRIMARY KEY,                     -- random token
      media_id        INTEGER NOT NULL UNIQUE REFERENCES media(id) ON DELETE CASCADE,
      user_id         INTEGER NOT NULL REFERENCES users(id),
      total_bytes     INTEGER NOT NULL,
      received_bytes  INTEGER NOT NULL DEFAULT 0,
      status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','complete','failed')),
      error           TEXT,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL
    );
    `,
  },
  {
    id: 4,
    name: "built tours, frames and verification",
    sql: `
    -- The processed, public-safe images of a built tour (resized, metadata stripped).
    -- Raw uploads stay private in media; renters only ever get these.
    CREATE TABLE scene_frames (
      id          INTEGER PRIMARY KEY,
      scene_id    INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
      media_id    INTEGER NOT NULL REFERENCES media(id),
      seq         INTEGER NOT NULL,              -- spin slice or photo order
      yaw         REAL,                          -- direction in degrees (spins), from the spin start
      kind        TEXT NOT NULL CHECK (kind IN ('frame','video')),
      lg_key      TEXT NOT NULL,                 -- big image (or the video file)
      sm_key      TEXT,                          -- small image for low-data mode / video poster
      width       INTEGER,
      height      INTEGER,
      UNIQUE (scene_id, seq)
    );

    -- Whether the tour earned the Verified badge, why not if it didn't, and when it was shot.
    ALTER TABLE tours ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE tours ADD COLUMN verified_reason TEXT;
    ALTER TABLE tours ADD COLUMN captured_at TEXT;
    ALTER TABLE tours ADD COLUMN cover_scene_id INTEGER REFERENCES scenes(id) ON DELETE SET NULL;
    ALTER TABLE tours ADD COLUMN cover_seq INTEGER;
    ALTER TABLE tours ADD COLUMN built_at TEXT;
    `,
  },
  {
    id: 5,
    name: "verified badge only from a published tour",
    sql: `
    -- The badge must come from a real, checked tour. Sample listings created before tours existed
    -- claimed it without one; clear the claim (the listings themselves are untouched).
    UPDATE listings SET verified_tour = 0, tour_captured_at = NULL
    WHERE id NOT IN (SELECT listing_id FROM tours WHERE status = 'published' AND verified = 1);
    `,
  },
  {
    id: 6,
    name: "visits, chat, reminders and insights",
    sql: `
    -- Who has to answer a requested visit next: the owner (a new request) or the renter (the owner proposed a new time).
    ALTER TABLE visits ADD COLUMN awaiting TEXT NOT NULL DEFAULT 'owner';
    ALTER TABLE visits ADD COLUMN people INTEGER NOT NULL DEFAULT 1;      -- how many are coming
    ALTER TABLE visits ADD COLUMN mover TEXT;                             -- family, bachelor_men, bachelor_women, company
    ALTER TABLE visits ADD COLUMN reason TEXT;                            -- why it was declined or cancelled
    ALTER TABLE visits ADD COLUMN cancelled_by TEXT;                      -- renter, owner or system
    ALTER TABLE visits ADD COLUMN reschedules INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE visits ADD COLUMN confirmed_at TEXT;
    CREATE INDEX idx_visits_renter ON visits(renter_id, status);

    -- Every visit change, with the time it was for and who made it.
    CREATE TABLE visit_status_history (
      id           INTEGER PRIMARY KEY,
      visit_id     INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
      from_status  TEXT,
      to_status    TEXT NOT NULL,
      slot_start   TEXT NOT NULL,
      by_role      TEXT NOT NULL,                                       -- renter, owner or system
      by_user_id   INTEGER REFERENCES users(id),
      note         TEXT,
      at           TEXT NOT NULL
    );

    -- A chat line is a message someone typed, or an event line ("Visit confirmed for Sat 10:30").
    ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text';
    CREATE INDEX idx_conversations_owner ON conversations(owner_id, last_message_at);
    CREATE INDEX idx_conversations_renter ON conversations(renter_id, last_message_at);

    -- Updates for a person: shown in the app, and sent on WhatsApp when they opted in (a stand-in for now).
    -- Reminders are queued with a future send_at and cancelled if the visit changes.
    CREATE TABLE notifications (
      id            INTEGER PRIMARY KEY,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind          TEXT NOT NULL,
      title         TEXT NOT NULL,
      body          TEXT NOT NULL DEFAULT '',
      link          TEXT,
      visit_id      INTEGER REFERENCES visits(id) ON DELETE CASCADE,
      send_at       TEXT NOT NULL,
      sent_at       TEXT,
      whatsapp_at   TEXT,
      read_at       TEXT,
      cancelled_at  TEXT,
      created_at    TEXT NOT NULL
    );
    CREATE INDEX idx_notifications_user ON notifications(user_id, sent_at);
    CREATE INDEX idx_notifications_due ON notifications(send_at) WHERE sent_at IS NULL AND cancelled_at IS NULL;

    -- Opt-in for WhatsApp visit confirmations and reminders.
    ALTER TABLE users ADD COLUMN whatsapp_opt_in INTEGER NOT NULL DEFAULT 0;

    -- What renters do on a listing, for the owner's insights. One view / tour open per viewer per day.
    CREATE TABLE listing_events (
      id          INTEGER PRIMARY KEY,
      listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('view','tour_open','tour_time')),
      viewer_key  TEXT NOT NULL,                                        -- u:<user id> or v:<random browser id>
      day         TEXT NOT NULL,                                        -- India date, YYYY-MM-DD
      seconds     INTEGER NOT NULL DEFAULT 0,
      at          TEXT NOT NULL
    );
    CREATE INDEX idx_events_listing ON listing_events(listing_id, kind, day);
    CREATE UNIQUE INDEX idx_events_once ON listing_events(listing_id, kind, viewer_key, day) WHERE kind <> 'tour_time';
    `,
  },
  {
    id: 7,
    name: "trust: reports, blocks, rate limits, audit, availability check, deletion",
    sql: `
    -- A report can be about a person (from a chat) as well as a home; rule reports say which rule fired.
    ALTER TABLE reports ADD COLUMN user_id INTEGER REFERENCES users(id);
    ALTER TABLE reports ADD COLUMN rule TEXT;
    ALTER TABLE reports ADD COLUMN resolution_note TEXT;
    CREATE INDEX idx_reports_listing ON reports(listing_id, status);
    CREATE INDEX idx_reports_status ON reports(status, created_at);

    -- Hidden from renters while reports are checked (the status does not change).
    ALTER TABLE listings ADD COLUMN under_review INTEGER NOT NULL DEFAULT 0;
    -- When we last asked the owner "Still available?" (the 7-day check).
    ALTER TABLE listings ADD COLUMN availability_asked_at TEXT;

    -- Account deletion: requested (7-day grace, can be cancelled by logging in), then erased.
    ALTER TABLE users ADD COLUMN deletion_requested_at TEXT;
    ALTER TABLE users ADD COLUMN deleted_at TEXT;

    -- One person blocks another: no messages or visit requests between them.
    CREATE TABLE blocks (
      blocker_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL,
      PRIMARY KEY (blocker_id, blocked_id)
    );
    CREATE INDEX idx_blocks_blocked ON blocks(blocked_id);

    -- Every action our team takes (and automatic ones, with admin_id NULL), for accountability.
    CREATE TABLE admin_audit (
      id           INTEGER PRIMARY KEY,
      admin_id     INTEGER REFERENCES users(id),
      action       TEXT NOT NULL,
      target_type  TEXT NOT NULL,           -- listing, report, user, job, import
      target_id    INTEGER,
      note         TEXT,
      at           TEXT NOT NULL
    );
    CREATE INDEX idx_audit_at ON admin_audit(at);

    -- A shared rate limiter: one row per counted action, old rows are cleaned up by the worker.
    CREATE TABLE rate_hits (
      bucket  TEXT NOT NULL,
      key     TEXT NOT NULL,
      at      TEXT NOT NULL
    );
    CREATE INDEX idx_rate_hits ON rate_hits(bucket, key, at);
    `,
  },
  {
    id: 8,
    name: "guided 3D walkthrough: two passes per room",
    sql: `
    -- 3D walkthrough rooms are filmed twice: 'waist' then 'chest'. NULL for every other kind of file.
    ALTER TABLE media ADD COLUMN capture_pass TEXT CHECK (capture_pass IN ('waist','chest'));
    -- The phone's own check of that take (coverage, pace, upright, light), as JSON. Shown, never trusted for the badge.
    ALTER TABLE media ADD COLUMN pass_report TEXT;
    `,
  },
  {
    id: 9,
    name: "3D rooms built from the walkthrough passes",
    sql: `
    -- One row per 3D walkthrough room: the 3D build's progress and, when ready, the compact .splat file
    -- (a key under TOUR_DIR, served like the tour images) and where the viewer should start.
    CREATE TABLE scene_3d (
      scene_id     INTEGER PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,
      status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','ready','failed')),
      step         TEXT,                 -- the step running now, in plain words
      reason       TEXT,                 -- why it failed, for the owner
      splat_key    TEXT,                 -- <tourId>/<sceneId>/room-<n>.splat
      splat_bytes  INTEGER,
      stats        TEXT,                 -- JSON: frames used, joined, splats, seconds
      view         TEXT,                 -- JSON: { position, lookAt, up } for the viewer's first view
      queued_at    TEXT NOT NULL,
      started_at   TEXT,
      finished_at  TEXT
    );
    `,
  },
  {
    id: 10,
    name: "speed and reliability: indexes for every busy lookup, and the error log",
    sql: `
    -- Lookups that were full-table scans (checked with EXPLAIN QUERY PLAN on 2026-11-25).
    CREATE INDEX IF NOT EXISTS idx_tours_listing ON tours(listing_id, version);
    CREATE INDEX IF NOT EXISTS idx_scenes_tour ON scenes(tour_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_hotspots_scene ON hotspots(scene_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, type, id);
    CREATE INDEX IF NOT EXISTS idx_availability_listing ON availability(listing_id);
    CREATE INDEX IF NOT EXISTS idx_listing_history ON listing_status_history(listing_id, at);
    CREATE INDEX IF NOT EXISTS idx_visit_history ON visit_status_history(visit_id, at);
    CREATE INDEX IF NOT EXISTS idx_saved_listing ON saved_listings(listing_id);
    CREATE INDEX IF NOT EXISTS idx_events_viewer ON listing_events(viewer_key, kind, at);
    -- Errors from the server, the browser and the job worker. The same error in the same place within an hour is
    -- counted on one row (count, last_at) instead of filling the table. Phone numbers and tokens are removed before saving.
    CREATE TABLE error_log (
      id        INTEGER PRIMARY KEY,
      source    TEXT NOT NULL CHECK (source IN ('server','client','job')),
      place     TEXT NOT NULL,          -- the API path, page or job type
      message   TEXT NOT NULL,
      stack     TEXT,
      user_id   INTEGER,
      count     INTEGER NOT NULL DEFAULT 1,
      first_at  TEXT NOT NULL,
      last_at   TEXT NOT NULL
    );
    CREATE INDEX idx_error_log_last ON error_log(last_at);
    CREATE INDEX idx_error_log_same ON error_log(source, place, message, last_at);
    `,
  },
  {
    id: 11,
    name: "browser push: one row per phone or browser that turned on notifications",
    sql: `
    -- endpoint is the push service address for that browser (only real push services are accepted). The same
    -- browser signing in as someone else moves the row to them. Removed when the service answers 404/410,
    -- after 5 failures in a row, on log out from that browser, and when the account is erased.
    CREATE TABLE push_subscriptions (
      id            INTEGER PRIMARY KEY,
      user_id       INTEGER NOT NULL REFERENCES users(id),
      endpoint      TEXT NOT NULL UNIQUE,
      p256dh        TEXT NOT NULL,
      auth          TEXT NOT NULL,
      device        TEXT,
      created_at    TEXT NOT NULL,
      last_sent_at  TEXT,
      failures      INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX idx_push_user ON push_subscriptions(user_id);
    `,
  },
  {
    id: 12,
    name: "onboarding: what a new renter is looking for, and when they finished (or skipped) the welcome",
    sql: `
    ALTER TABLE users ADD COLUMN search_prefs TEXT;   -- JSON {locality, max, bhk, moveIn, tenant} from /welcome
    ALTER TABLE users ADD COLUMN onboarded_at TEXT;   -- set when /welcome is finished or skipped
    -- Everyone who joined before this step has already found their way around.
    UPDATE users SET onboarded_at = created_at;
    `,
  },
  {
    id: 13,
    name: "Bengaluru essentials: which way a home's main door faces",
    sql: `
    ALTER TABLE listings ADD COLUMN facing TEXT;   -- n, ne, e, se, s, sw, w, nw, or empty; see FACING in listing.ts
    `,
  },
  {
    id: 14,
    name: "homes for sale (and room for short stays): what the lister wants to do, and the sale price",
    sql: `
    -- rent (the default, every home so far), sale, or stay (short stays, Part 30). A sale home keeps rent = 0.
    ALTER TABLE listings ADD COLUMN deal TEXT NOT NULL DEFAULT 'rent' CHECK (deal IN ('rent','sale','stay'));
    ALTER TABLE listings ADD COLUMN sale_price INTEGER CHECK (sale_price IS NULL OR sale_price >= 0);  -- rupees
    CREATE INDEX IF NOT EXISTS idx_listings_deal ON listings(deal, status);
    `,
  },
  {
    id: 15,
    name: "short stays (by the hour, night or month) and areas across India",
    sql: `
    -- A home can offer short stays on its own (deal = 'stay') or alongside long-term rent (deal = 'rent', stays = 1).
    ALTER TABLE listings ADD COLUMN stays INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE listings ADD COLUMN price_hour INTEGER CHECK (price_hour IS NULL OR price_hour > 0);
    ALTER TABLE listings ADD COLUMN price_night INTEGER CHECK (price_night IS NULL OR price_night > 0);
    ALTER TABLE listings ADD COLUMN price_month INTEGER CHECK (price_month IS NULL OR price_month > 0);
    ALTER TABLE listings ADD COLUMN min_hours INTEGER NOT NULL DEFAULT 3;
    ALTER TABLE listings ADD COLUMN max_guests INTEGER NOT NULL DEFAULT 2;
    ALTER TABLE listings ADD COLUMN stay_tags TEXT NOT NULL DEFAULT '[]';   -- JSON: see STAY_TAGS in listing.ts
    ALTER TABLE listings ADD COLUMN checkin_time TEXT NOT NULL DEFAULT '12:00';
    ALTER TABLE listings ADD COLUMN checkout_time TEXT NOT NULL DEFAULT '11:00';

    -- One row per stay request. Money in whole rupees; the guest pays the host at the home. Status rules: lib/stays/rules.ts.
    CREATE TABLE stay_bookings (
      id           INTEGER PRIMARY KEY,
      listing_id   INTEGER NOT NULL REFERENCES listings(id),
      guest_id     INTEGER NOT NULL REFERENCES users(id),
      unit         TEXT NOT NULL CHECK (unit IN ('hour','night','month')),
      start_at     TEXT NOT NULL,
      end_at       TEXT NOT NULL,
      units        INTEGER NOT NULL CHECK (units > 0),
      rate         INTEGER NOT NULL CHECK (rate > 0),
      total        INTEGER NOT NULL CHECK (total > 0),
      guests       INTEGER NOT NULL CHECK (guests BETWEEN 1 AND 20),
      note         TEXT,
      status       TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','declined','cancelled','completed','no_show')),
      reason       TEXT,
      cancelled_by TEXT,
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL
    );
    CREATE INDEX idx_stays_listing ON stay_bookings(listing_id, status, start_at);
    CREATE INDEX idx_stays_guest ON stay_bookings(guest_id, status);
    CREATE TABLE stay_status_history (
      id          INTEGER PRIMARY KEY,
      booking_id  INTEGER NOT NULL REFERENCES stay_bookings(id),
      from_status TEXT,
      to_status   TEXT NOT NULL,
      by_role     TEXT NOT NULL,
      by_user_id  INTEGER,
      reason      TEXT,
      at          TEXT NOT NULL
    );
    CREATE INDEX idx_stay_history ON stay_status_history(booking_id, at);

    -- Areas across India (cities and pilgrimage towns, one area each for now), from lib/places.ts on 2026-11-27.
    INSERT OR IGNORE INTO localities (name, slug, city, lat, lng, landmarks) VALUES
      ('Mysuru', 'mysuru', 'Mysuru', 12.2958, 76.6394, 'Chamundeshwari Temple'),
      ('Udupi', 'udupi', 'Udupi', 13.3409, 74.7421, 'Sri Krishna Matha'),
      ('Dharmasthala', 'dharmasthala', 'Dharmasthala', 12.948, 75.3813, 'Sri Manjunatha Temple'),
      ('Shravanabelagola', 'shravanabelagola', 'Shravanabelagola', 12.859, 76.484, 'Gommateshwara (Bahubali)'),
      ('Melkote', 'melkote', 'Melkote', 12.6626, 76.645, 'Cheluvanarayana Swamy Temple'),
      ('Mumbai', 'mumbai', 'Mumbai', 19.076, 72.8777, 'Siddhivinayak Temple, Haji Ali Dargah'),
      ('Pune', 'pune', 'Pune', 18.5204, 73.8567, ''),
      ('Shirdi', 'shirdi', 'Shirdi', 19.7669, 74.4774, 'Sai Baba Samadhi Mandir'),
      ('Delhi', 'delhi', 'Delhi', 28.6139, 77.209, 'Jama Masjid, Gurudwara Bangla Sahib'),
      ('Varanasi', 'varanasi', 'Varanasi', 25.3176, 82.9739, 'Kashi Vishwanath Temple'),
      ('Vrindavan', 'vrindavan', 'Vrindavan', 27.565, 77.6593, 'Banke Bihari Temple'),
      ('Haridwar', 'haridwar', 'Haridwar', 29.9457, 78.1642, 'Har Ki Pauri'),
      ('Rishikesh', 'rishikesh', 'Rishikesh', 30.0869, 78.2676, ''),
      ('Ujjain', 'ujjain', 'Ujjain', 23.1765, 75.7885, 'Mahakaleshwar Jyotirlinga'),
      ('Ajmer', 'ajmer', 'Ajmer', 26.4499, 74.6399, 'Ajmer Sharif Dargah'),
      ('Jaipur', 'jaipur', 'Jaipur', 26.9124, 75.7873, ''),
      ('Bodh Gaya', 'bodh-gaya', 'Bodh Gaya', 24.6961, 84.9869, 'Mahabodhi Temple'),
      ('Amritsar', 'amritsar', 'Amritsar', 31.634, 74.8723, 'Sri Harmandir Sahib (Golden Temple)'),
      ('Hyderabad', 'hyderabad', 'Hyderabad', 17.385, 78.4867, ''),
      ('Tirupati', 'tirupati', 'Tirupati', 13.6288, 79.4192, 'Sri Venkateswara Temple, Tirumala'),
      ('Chennai', 'chennai', 'Chennai', 13.0827, 80.2707, ''),
      ('Madurai', 'madurai', 'Madurai', 9.9252, 78.1198, 'Meenakshi Amman Temple'),
      ('Velankanni', 'velankanni', 'Velankanni', 10.6809, 79.8496, 'Basilica of Our Lady of Good Health'),
      ('Rameswaram', 'rameswaram', 'Rameswaram', 9.2881, 79.3129, 'Ramanathaswamy Temple'),
      ('Kochi', 'kochi', 'Kochi', 9.9312, 76.2673, ''),
      ('Guruvayur', 'guruvayur', 'Guruvayur', 10.5946, 76.04, 'Guruvayur Sri Krishna Temple'),
      ('Kolkata', 'kolkata', 'Kolkata', 22.5726, 88.3639, ''),
      ('Puri', 'puri', 'Puri', 19.8135, 85.8312, 'Jagannath Temple'),
      ('Ahmedabad', 'ahmedabad', 'Ahmedabad', 23.0225, 72.5714, ''),
      ('Dwarka', 'dwarka', 'Dwarka', 22.2394, 68.9678, 'Dwarkadhish Temple'),
      ('Goa (Panaji)', 'goa', 'Goa (Panaji)', 15.4909, 73.8278, 'Basilica of Bom Jesus');
    `,
  },
  {
    id: 16,
    name: "about-you answers, saved searches with alerts",
    sql: `
    -- Optional answers from /about-you (lib/aboutYou.ts): private to the person, exported, erased with the account.
    ALTER TABLE users ADD COLUMN about_json TEXT;
    ALTER TABLE users ADD COLUMN about_at TEXT;

    -- A search someone saved from /rent. query is the /rent query string (lib/searchFilters.ts toQuery).
    -- alerted_until: homes that went live up to this time have already been considered for an alert.
    CREATE TABLE saved_searches (
      id             INTEGER PRIMARY KEY,
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label          TEXT NOT NULL,
      query          TEXT NOT NULL,
      alert          INTEGER NOT NULL DEFAULT 1,
      alerted_until  TEXT NOT NULL,
      last_alert_at  TEXT,
      created_at     TEXT NOT NULL
    );
    CREATE INDEX idx_saved_searches_user ON saved_searches(user_id);
    CREATE INDEX idx_saved_searches_alert ON saved_searches(alert, alerted_until);
    `,
  },
  {
    id: 17,
    name: "live at once, reviewed after; 3D rooms in the public showcase",
    sql: `
    -- Part 33: owners publish straight to live; our team reviews afterwards. Homes approved under the old rule
    -- (review first) count as reviewed.
    ALTER TABLE listings ADD COLUMN reviewed_at TEXT;
    ALTER TABLE listings ADD COLUMN reviewed_by INTEGER REFERENCES users(id);
    UPDATE listings SET reviewed_at = COALESCE(published_at, updated_at) WHERE status IN ('live','paused','rented','expired');
    CREATE INDEX idx_listings_review ON listings(status, reviewed_at);

    -- A 3D room our team chose for the public 3D showcase page (/3d): its model files are public while this is on.
    ALTER TABLE scene_3d ADD COLUMN showcase INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE scene_3d ADD COLUMN showcase_title TEXT;
    `,
  },
  {
    id: 18,
    name: "the team approves floor plans",
    sql: `
    -- Part 35: our team approves an owner's floor plan after it's published (like homes: shown at once, checked after).
    -- Saving the plan again clears the approval, so every change gets looked at.
    ALTER TABLE floor_plans ADD COLUMN reviewed_at TEXT;
    ALTER TABLE floor_plans ADD COLUMN reviewed_by INTEGER REFERENCES users(id);
    `,
  },
];
