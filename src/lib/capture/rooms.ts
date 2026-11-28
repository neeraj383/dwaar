// The room-by-room checklist and the coaching prompts for each kind of room.
// Pure (no imports) so the browser, the server and tests can all use it.

export type RoomType =
  | "entrance" | "living" | "kitchen" | "bedroom" | "bathroom" | "balcony"
  | "dining" | "pooja" | "utility" | "study" | "terrace" | "room" | "other";

export type PlannedRoom = { name: string; type: RoomType };

// Short, spoken-friendly tips. The first one is read out loud when voice prompts are on.
export const ROOM_PROMPTS: Record<RoomType, string[]> = {
  entrance: ["Open the main door fully", "Stand just inside the door"],
  living: ["Switch the lights on", "Turn the fans off. Moving blades blur the photo", "Open the curtains"],
  kitchen: ["Switch the lights on", "Clear the counter if you can", "Open the window"],
  bedroom: ["Open the curtains", "Switch the lights on", "Make the bed if you can"],
  bathroom: ["Switch the light on", "Close the toilet lid", "Stand near the door"],
  balcony: ["Shoot in daylight", "Show the view"],
  dining: ["Switch the lights on", "Turn the fans off"],
  pooja: ["Switch the light on"],
  utility: ["Switch the light on", "Show the washing machine point"],
  study: ["Switch the lights on", "Open the curtains"],
  terrace: ["Shoot in daylight", "Show the water tank and view"],
  room: ["Switch the lights on", "Open the curtains", "Turn the fans off"],
  other: ["Switch the lights on"],
};

export const EXTRA_ROOMS: PlannedRoom[] = [
  { name: "Dining area", type: "dining" },
  { name: "Pooja room", type: "pooja" },
  { name: "Utility area", type: "utility" },
  { name: "Study", type: "study" },
  { name: "Terrace", type: "terrace" },
  { name: "Balcony", type: "balcony" },
];

// Builds the starting checklist from the listing: 0 BHK means 1 RK.
export function roomChecklist(bhk: number, bathrooms: number, amenities: string[] = []): PlannedRoom[] {
  const rooms: PlannedRoom[] = [{ name: "Entrance", type: "entrance" }];
  if (bhk === 0) {
    rooms.push({ name: "Room", type: "room" }, { name: "Kitchenette", type: "kitchen" });
  } else {
    rooms.push({ name: "Living room", type: "living" }, { name: "Kitchen", type: "kitchen" });
    for (let i = 1; i <= bhk; i++) {
      rooms.push({ name: bhk === 1 ? "Bedroom" : i === 1 ? "Master bedroom" : `Bedroom ${i}`, type: "bedroom" });
    }
  }
  const baths = Math.max(1, Math.min(bathrooms || 1, 6));
  for (let i = 1; i <= baths; i++) rooms.push({ name: baths === 1 ? "Bathroom" : `Bathroom ${i}`, type: "bathroom" });
  if (amenities.includes("balcony")) rooms.push({ name: "Balcony", type: "balcony" });
  return rooms;
}

// The standing instruction for each capture mode.
export const MODE_TIPS = {
  spin: "Stand in the middle of the room. Hold the phone upright at chest height and turn slowly on the spot until the ring is full.",
  photos: "Take 3 to 6 photos from the corners, so every wall is seen at least once.",
  video: "Walk slowly into the room and turn once. Keep the phone upright. Up to 60 seconds.",
  walk3d: "Each room twice: first with the phone at your waist, then at your chest. Walk slowly along the walls, pointing into the room.",
} as const;

export type CaptureMode = keyof typeof MODE_TIPS;
