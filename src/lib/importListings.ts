import "server-only";
import { AuthError, type User } from "./auth";
import { csvObjects } from "./csv";
import { db, nowIso, tx } from "./db";
import { blurPoint } from "./geo";
import { AMENITIES, FURNISHING, PROPERTY_TYPES, TENANT_PREFS, bhkLabel } from "./listing";
import { checkListingPatch, crossFieldError, fieldGroups, type ListingFields } from "./listingInput";
import { writeHistory } from "./listingStatus";
import { readAmount } from "./parseListingText";
import { maskPhone, normalizeMobile, toE164 } from "./phone";

// Bulk import of homes from a spreadsheet (CSV), for our team.
// Only for owners who agreed to be listed. Every row becomes a DRAFT that its owner must check and submit:
// nothing an import creates is ever shown to renters until the owner confirms it.

export const IMPORT_COLUMNS = [
  "owner_phone", "owner_name", "locality", "property_type", "bhk", "bathrooms", "furnishing",
  "rent", "deposit", "maintenance", "area_sqft", "floor", "total_floors", "available_from",
  "tenant_prefs", "pets_allowed", "amenities", "address", "lat", "lng", "title", "description",
] as const;
const REQUIRED = ["owner_phone", "owner_name", "locality", "bhk", "rent"];
const MAX_ROWS = 500;

export type ImportRow = {
  line: number; // spreadsheet line number (header is line 1)
  ok: boolean;
  errors: string[];
  warnings: string[];
  preview: { owner: string; locality: string; home: string; rent: string };
  ownerPhone?: string;
  ownerName?: string;
  values?: Record<string, string | number | null>;
};

export type ImportCheck = { rows: ImportRow[]; missingColumns: string[]; unknownColumns: string[]; tooMany: boolean };

type Loc = { id: number; name: string; slug: string };

// Reads and checks every row without saving anything.
export function checkImport(csvText: string): ImportCheck {
  const { headers, records } = csvObjects(csvText);
  const missingColumns = REQUIRED.filter((c) => !headers.includes(c));
  const unknownColumns = headers.filter((h) => !(IMPORT_COLUMNS as readonly string[]).includes(h));
  if (missingColumns.length) return { rows: [], missingColumns, unknownColumns, tooMany: false };

  const conn = db();
  const localities = conn.prepare("SELECT id, name, slug FROM localities").all() as Loc[];
  const localityIds = new Set(localities.map((l) => l.id));
  const seen = new Set<string>();

  const rows = records.slice(0, MAX_ROWS).map((rec, i) => checkRow(rec, i + 2, localities, localityIds, seen));
  return { rows, missingColumns, unknownColumns, tooMany: records.length > MAX_ROWS };
}

function checkRow(rec: Record<string, string>, line: number, localities: Loc[], localityIds: Set<number>, seen: Set<string>): ImportRow {
  const errors: string[] = [];
  const warnings: string[] = [];
  const raw: Record<string, unknown> = {};

  const phone = normalizeMobile(rec.owner_phone);
  if (!phone) errors.push("owner_phone must be a 10-digit Indian mobile");
  const name = (rec.owner_name || "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 60) errors.push("owner_name should be 2 to 60 characters");

  const loc = findLocality(rec.locality, localities);
  if (!loc) errors.push(`locality "${rec.locality}" isn't one of our localities`);
  else raw.locality_id = loc.id;

  const bhk = readBhk(rec.bhk);
  if (bhk === null) errors.push('bhk should be like "2", "2 BHK" or "1 RK"');
  else raw.bhk = bhk;

  for (const key of ["rent", "deposit", "maintenance"] as const) {
    if (!rec[key]) continue;
    const m = rec[key].replace(/\s+/g, "").match(/^(?:₹|rs\.?)?([\d,]+(?:\.\d+)?)(k|l|lakh|lakhs|lac)?$/i);
    const v = m ? readAmount(m[1], m[2]) : null;
    if (v === null && rec[key] !== "0") errors.push(`${key} "${rec[key]}" isn't an amount`);
    else raw[key] = v ?? 0;
  }
  for (const key of ["bathrooms", "area_sqft", "floor", "total_floors"] as const) {
    if (rec[key]) raw[key] = /^\d+$/.test(rec[key]) ? Number(rec[key]) : rec[key];
  }

  if (rec.property_type) raw.property_type = matchKey(rec.property_type, PROPERTY_TYPES) ?? rec.property_type;
  if (rec.furnishing) raw.furnishing = matchKey(rec.furnishing, FURNISHING) ?? furnishingWord(rec.furnishing);
  if (rec.tenant_prefs) raw.tenant_prefs = splitList(rec.tenant_prefs).map((x) => matchKey(x, TENANT_PREFS) ?? x);
  if (rec.amenities) raw.amenities = splitList(rec.amenities).map((x) => matchKey(x, AMENITIES) ?? x);
  if (rec.pets_allowed) {
    const p = rec.pets_allowed.toLowerCase();
    if (["yes", "y", "true", "1", "allowed"].includes(p)) raw.pets_allowed = true;
    else if (["no", "n", "false", "0", "not allowed"].includes(p)) raw.pets_allowed = false;
    else errors.push("pets_allowed should be yes or no");
  }
  if (rec.available_from) {
    const d = readDate(rec.available_from);
    if (!d) errors.push('available_from should be a date like 2026-12-01 or 01/12/2026');
    else raw.available_from = d;
  }
  if (rec.address) raw.address_line = rec.address;
  if (rec.lat || rec.lng) {
    raw.lat = Number(rec.lat);
    raw.lng = Number(rec.lng);
  } else warnings.push("no map pin: the owner will add it");
  if (rec.title) raw.title = rec.title;
  if (rec.description) raw.description = rec.description;

  // Reuse the same field checks as the owner form.
  const values: Record<string, string | number | null> = {};
  for (const part of fieldGroups(raw)) {
    const r = checkListingPatch(part, localityIds);
    if (r.error) errors.push(r.error.replace(/\.$/, ""));
    else Object.assign(values, r.values);
  }
  const cross = crossFieldError(values as Partial<ListingFields>);
  if (cross) errors.push(cross.replace(/\.$/, ""));

  // The same home twice in one file.
  const key = `${phone}|${values.locality_id}|${values.bhk}|${values.rent}`;
  if (phone && seen.has(key)) errors.push("same owner, locality, size and rent as an earlier row");
  seen.add(key);

  // Already in the app.
  if (phone && !errors.length) {
    const dup = db()
      .prepare(
        `SELECT l.id FROM listings l JOIN users u ON u.id = l.owner_id
         WHERE u.phone = ? AND l.locality_id = ? AND l.bhk = ? AND l.rent = ? AND l.status NOT IN ('rented','expired')`,
      )
      .get(toE164(phone), values.locality_id ?? null, values.bhk ?? null, values.rent ?? null);
    if (dup) errors.push("this owner already has the same home in the app");
  }

  return {
    line,
    ok: errors.length === 0,
    errors,
    warnings,
    preview: {
      owner: phone ? `${name || "?"} · ${maskPhone(toE164(phone))}` : name || "?",
      locality: loc?.name ?? rec.locality ?? "",
      home: bhk === null ? rec.bhk : bhkLabel(bhk),
      rent: typeof values.rent === "number" ? `₹${values.rent.toLocaleString("en-IN")}` : rec.rent,
    },
    ownerPhone: phone ?? undefined,
    ownerName: name,
    values,
  };
}

// Saves every valid row as a draft for its owner, in one transaction. Returns the new listing ids.
export function runImport(admin: User, csvText: string, filename: string | null, permission: boolean) {
  if (admin.admin_role !== "operations" && admin.admin_role !== "super_admin") {
    throw new AuthError("Only operations or super-admins can import homes.", 403);
  }
  if (!permission) throw new AuthError("Please confirm every owner in this file agreed to be listed.", 400);
  const check = checkImport(csvText);
  if (check.missingColumns.length) throw new AuthError(`The file is missing columns: ${check.missingColumns.join(", ")}.`, 400);
  const good = check.rows.filter((r) => r.ok);
  if (!good.length) throw new AuthError("No rows are ready to import. Fix the errors and check the file again.", 400);

  return tx((conn) => {
    const now = nowIso();
    const batch = Number(
      conn
        .prepare(
          `INSERT INTO import_batches (admin_id, filename, rows_total, rows_imported, permission_confirmed_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(admin.id, filename?.slice(0, 120) ?? null, check.rows.length, good.length, now, now).lastInsertRowid,
    );
    const ids: number[] = [];
    let newOwners = 0;

    for (const row of good) {
      const phone = toE164(row.ownerPhone!);
      let owner = conn.prepare("SELECT id, role, name FROM users WHERE phone = ?").get(phone) as
        | { id: number; role: string; name: string | null }
        | undefined;
      if (!owner) {
        // No consent yet: they'll be asked to agree when they first log in.
        const r = conn
          .prepare("INSERT INTO users (phone, name, role, created_at) VALUES (?, ?, 'owner', ?)")
          .run(phone, row.ownerName!, now);
        owner = { id: Number(r.lastInsertRowid), role: "owner", name: row.ownerName! };
        newOwners++;
      } else if (owner.role !== "owner") {
        conn.prepare("UPDATE users SET role = 'owner' WHERE id = ?").run(owner.id);
      }

      // Placeholders first, then the row's own values on top (each column appears once in the INSERT).
      const v: Record<string, string | number | null> = { title: "", bhk: 1, rent: 0, ...row.values! };
      if (v.title === null) v.title = "";
      if (typeof v.lat === "number" && typeof v.lng === "number") {
        const b = blurPoint(v.lat, v.lng);
        v.blur_lat = b.lat;
        v.blur_lng = b.lng;
      }
      const cols = Object.keys(v);
      const r = conn
        .prepare(
          `INSERT INTO listings (owner_id, status, source, import_batch_id, needs_owner_check, created_at, updated_at, ${cols.join(", ")})
           VALUES (?, 'draft', 'import', ?, 1, ?, ?, ${cols.map(() => "?").join(", ")})`,
        )
        .run(owner.id, batch, now, now, ...cols.map((c) => v[c]));
      const id = Number(r.lastInsertRowid);
      writeHistory(conn, id, null, "draft", admin.id, `Added by our team (import #${batch})`);
      ids.push(id);
    }
    return { batch, imported: ids.length, skipped: check.rows.length - good.length, newOwners, ids };
  });
}

// A starter file with the right columns and two example rows.
export function templateCsv(): string {
  return [
    IMPORT_COLUMNS.join(","),
    '9876543210,Asha Kumar,HSR Layout,apartment,2,2,semi,28000,150000,2500,1100,3,5,2026-12-01,family;company,no,lift;power_backup;parking_car,"Flat 302, 14th Cross, Sector 2",12.9121,77.6446,,"Bright corner flat near Agara Lake with Cauvery water."',
    '9123456780,Imran Pasha,Thanisandra,builder_floor,1 RK,1,full,14000,50000,0,350,2,3,01/12/2026,bachelor_men,no,,,,,,',
  ].join("\n") + "\n";
}

function findLocality(input: string | undefined, localities: Loc[]): Loc | undefined {
  const s = (input || "").trim().toLowerCase();
  if (!s) return undefined;
  return localities.find((l) => l.name.toLowerCase() === s || l.slug === s.replace(/[^a-z0-9]+/g, "-"));
}

function readBhk(input: string | undefined): number | null {
  const s = (input || "").trim().toLowerCase();
  if (/^1\s*rk$|^rk$|^studio$|^0$/.test(s)) return 0;
  const m = s.match(/^(\d)\s*(bhk)?$/);
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 6 ? Number(m[1]) : null;
}

// Accepts either the key ("bachelor_men") or the label ("Bachelors (men)"), any case.
function matchKey(input: string, options: Record<string, string>): string | undefined {
  const s = input.trim().toLowerCase();
  return Object.entries(options).find(([k, v]) => k === s.replace(/[\s-]+/g, "_") || v.toLowerCase() === s)?.[0];
}

function furnishingWord(s: string): string {
  const t = s.toLowerCase();
  if (t.includes("semi")) return "semi";
  if (t.includes("un") || t.includes("bare")) return "unfurnished";
  if (t.includes("full")) return "full";
  return s;
}

function splitList(s: string): string[] {
  return s.split(/[;|]/).map((x) => x.trim()).filter(Boolean);
}

// 2026-12-01, 01/12/2026, 1-12-2026 (Indian day/month order)
function readDate(s: string): string | null {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
