// Sample photos for sample homes (Part 21, 2026-11-24): real apartment and house photos from Unsplash (free for
// commercial use under the Unsplash License, no credit required; we credit them anyway on /design). They live in
// public/sample/ as <name>.webp (1280×960) and <name>-sm.webp (640×480).
//
// Rules, because Moovin is about trust:
//  - Only homes WITHOUT a published tour get them, and only in development or the sample-data perf check
//    (never on the live site, whose homes are all real).
//  - They're always labelled "Sample photo" and never count towards Verified.
// Pure (no database), so the picker is unit-tested.

export type SampleKind = "living" | "bedroom" | "kitchen" | "bathroom" | "balcony" | "building" | "house";
export type SamplePhoto = { lg: string; sm: string; alt: string; kind: SampleKind; source: string };

// [file name, kind, description, Unsplash photo id]
const ROWS: [string, SampleKind, string, string][] = [
["living-1","living","A living room with a large window","1583847268964-b28dc8f51f92"],
["living-2","living","A sunlit living room with a desk and sofa","1613575831056-0acd5da8f085"],
["living-3","living","A modern living room with a sectional sofa","1758448511322-8bfc73daf606"],
["living-4","living","A white and brown living room","1612419299101-6c294dc2901d"],
["living-5","living","A round wooden table near a white sofa","1600493505873-cddd69453072"],
["living-6","living","A living room with a large window","1665249934445-1de680641f50"],
["living-7","living","A minimal living room with a large window","1759691555285-74005fcf3ddf"],
["bedroom-1","bedroom","A bedroom with lamps on both nightstands","1560448075-57d0285fc59b"],
["bedroom-2","bedroom","A white bed with black and white pillows","1630699375019-c334927264df"],
["bedroom-3","bedroom","A bedroom with a desk and chair","1652882860938-f90aa298e644"],
["bedroom-4","bedroom","A bed next to a window","1649068559107-e5d936141e44"],
["bedroom-5","bedroom","A bed with white linen","1612320582827-a95ab2596dbc"],
["bedroom-6","bedroom","A modern bedroom with a large window","1771287491132-4954b32210d6"],
["kitchen-1","kitchen","A white and black kitchen","1630699144641-72fa7a6b8aa1"],
["kitchen-2","kitchen","A kitchen with a green tiled backsplash","1755624222023-621f7718950b"],
["kitchen-3","kitchen","A kitchen with an island and bar stools","1759691337957-ebc9ed54dc44"],
["kitchen-4","kitchen","A kitchen with steel appliances and wooden floors","1773098587137-1a62971cfedb"],
["kitchen-5","kitchen","A kitchen with a refrigerator next to the counter","1715985160053-d339e8b6eb94"],
["bathroom-1","bathroom","A bathroom with a shower and vanity","1584622650111-993a426fbf0a"],
["bathroom-2","bathroom","A bathroom with a bathtub and sink","1631889993959-41b4e9c6e3c5"],
["bathroom-3","bathroom","A bathroom with stone tiles and a wooden vanity","1763485956310-55f3c0e822d5"],
["bathroom-4","bathroom","A bathroom with a large mirror","1661107259637-4e1c55462428"],
["balcony-1","balcony","A balcony with chairs overlooking trees","1774685110793-e427dfa87467"],
["balcony-2","balcony","A balcony with a city view and a hanging chair","1776363116182-51694a04a1d5"],
["balcony-3","balcony","A balcony with a potted plant","1693585576674-2e1b7166f583"],
["building-1","building","A white apartment tower","1549499090-c9203d2b20ad"],
["building-2","building","An apartment building with many balconies","1639335944967-03b902ead5fd"],
["building-3","building","Apartment towers over a green landscape","1793028006853-eee83e9afb27"],
["building-4","building","Two apartment towers side by side","1632398461186-37c76a70062f"],
["building-5","building","A pink and white apartment building","1605640214887-5f1f80e46cd4"],
["house-1","house","A house with a car parked in front","1688653802629-5360086bf632"],
["house-2","house","A modern house with a large lawn","1673469110171-dbf5d19a8336"],
["house-3","house","A modern house among palm trees","1745761320791-5ae142edee8c"],
["house-4","house","A house among trees and bushes","1731518787237-5c3935796471"],
["house-5","house","A house with a fence in front","1686385798007-b14812307040"]

];

export const SAMPLE_PHOTOS: SamplePhoto[] = ROWS.map(([name, kind, alt, id]) => ({
  lg: `/sample/${name}.webp`, sm: `/sample/${name}-sm.webp`, alt, kind, source: `https://unsplash.com/photos/${id}`,
}));

const byKind = (k: SampleKind) => SAMPLE_PHOTOS.filter((p) => p.kind === k);

// Sample photos are shown only off the live site.
export function samplePhotosOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV !== "production" || env.SEED_SAMPLE_DATA === "1";
}

// A home's photos, the same every time for the same home: outside (a tower for flats, a house for houses and
// villas), the living room, one bedroom per BHK (at most 3), the kitchen, a bathroom, and a balcony for every other home.
export function samplePhotosFor(l: { id: number; bhk: number; property_type: string }): SamplePhoto[] {
  // A hash of the home's id (Knuth's multiplier), so neighbouring homes look different.
  const pick = (k: SampleKind, n = 0) => {
    const list = byKind(k);
    const h = Math.imul(l.id * 31 + n * 7 + k.length * 101, 2654435761) >>> 0;
    return list[h % list.length];
  };
  const outside = l.property_type === "independent_house" || l.property_type === "villa" ? "house" : "building";
  // Every third home leads with the outside view, the rest with the living room.
  const photos = l.id % 3 === 0 ? [pick(outside), pick("living")] : [pick("living"), pick(outside)];
  for (let b = 0; b < Math.min(3, Math.max(1, l.bhk)); b++) photos.push(pick("bedroom", b));
  photos.push(pick("kitchen"), pick("bathroom"));
  if (l.id % 2 === 0) photos.push(pick("balcony"));
  return photos.filter((p, i, a) => a.indexOf(p) === i);
}

// The one photo a small thumbnail shows (shortlist, compare), by the same rule as the cards: off the live site the
// sample photo leads; on it, only the home's own tour cover (or nothing, and the drawing is shown).
export function leadPhoto(l: { id: number; bhk: number; property_type: string }, tourCover: string | null): string | null {
  return samplePhotosOn() ? samplePhotosFor(l)[0].sm : tourCover;
}

// Sample homes' tours off the live site (2026-11-30): their spin and photo rooms were built from generated test
// pictures (coloured boxes), so each such room shows one sample photo of its kind instead (kitchen, bedroom,
// bathroom, balcony, else a living room), the same every time for the same home. Video rooms and rooms with a
// finished 3D model are real footage and stay as they are. The viewer labels the swapped rooms "Sample photos, not
// this home"; on the live site nothing changes.
type Frame = { seq: number; yaw: number | null; lg: string; sm: string | null; w: number | null; h: number | null };
type Scene = { id: number; type: string; mode: "spin" | "photos" | "video"; frames: Frame[]; three: { status: string } | null };
type Tour<S extends Scene> = { cover: { sceneId: number; seq: number; lg: string; sm: string | null } | null; scenes: S[]; bytesSm?: number };

export function roomKind(type: string): SampleKind {
  if (type === "kitchen" || type === "bedroom" || type === "bathroom" || type === "balcony") return type;
  return type === "terrace" ? "balcony" : "living";
}

export function withSampleRooms<S extends Scene, T extends Tour<S>>(tour: T, homeId: number): { tour: T; sampleScenes: number[] } {
  const used = new Map<SampleKind, number>();
  const sampleScenes: number[] = [];
  const scenes = tour.scenes.map((s) => {
    if (s.mode === "video" || s.three?.status === "ready") return s;
    const kind = roomKind(s.type);
    const n = used.get(kind) ?? 0;
    used.set(kind, n + 1);
    const list = byKind(kind);
    const p = list[(Math.imul(homeId * 31 + n * 7 + kind.length * 101, 2654435761) >>> 0) % list.length];
    sampleScenes.push(s.id);
    return { ...s, mode: "photos" as const, frames: [{ seq: 0, yaw: null, lg: p.lg, sm: p.sm, w: 1280, h: 960 }] };
  });
  const coverScene = tour.cover ? scenes.find((s) => s.id === tour.cover!.sceneId) : undefined;
  const cover = tour.cover && coverScene && sampleScenes.includes(coverScene.id)
    ? { sceneId: coverScene.id, seq: 0, lg: coverScene.frames[0].lg, sm: coverScene.frames[0].sm }
    : tour.cover;
  // The "Open the tour (x MB)" size: the kept rooms' share of the old total, plus about 26 KB per sample photo.
  const allFrames = tour.scenes.reduce((n, s) => n + s.frames.length, 0) || 1;
  const kept = tour.scenes.filter((s) => !sampleScenes.includes(s.id)).reduce((n, s) => n + s.frames.length, 0);
  const bytesSm = tour.bytesSm === undefined ? undefined : Math.round((tour.bytesSm * kept) / allFrames) + 26_000 * sampleScenes.length;
  return { tour: { ...tour, scenes, cover, ...(bytesSm === undefined ? {} : { bytesSm }) }, sampleScenes };
}
