// The floor-plan sketch: rooms as rectangles on a grid. Stored as JSON in floor_plans.data_json.
// Pure (no imports) so the editor, the server and tests share the same checks.

export type PlanRoom = { id: string; name: string; type: string; sceneId: number | null; x: number; y: number; w: number; h: number };
export type FloorPlan = { cellFt: number; cols: number; rows: number; rooms: PlanRoom[] };

export const PLAN_LIMITS = { cols: 24, rows: 30, maxRooms: 30, cellFt: [1, 5] as const };

export function emptyPlan(): FloorPlan {
  return { cellFt: 2, cols: 16, rows: 20, rooms: [] };
}

// Checks a plan from the browser. Returns the cleaned plan or an error message.
export function checkPlan(input: unknown, sceneIds: Set<number>): { plan: FloorPlan } | { error: string } {
  const p = input as Partial<FloorPlan> | null;
  if (!p || typeof p !== "object") return { error: "The floor plan is missing." };
  const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : NaN);
  const cellFt = int(p.cellFt), cols = int(p.cols), rows = int(p.rows);
  if (!(cellFt >= PLAN_LIMITS.cellFt[0] && cellFt <= PLAN_LIMITS.cellFt[1])) return { error: "Each grid square should be 1 to 5 feet." };
  if (!(cols >= 4 && cols <= PLAN_LIMITS.cols && rows >= 4 && rows <= PLAN_LIMITS.rows)) return { error: "The grid size is out of range." };
  if (!Array.isArray(p.rooms) || p.rooms.length > PLAN_LIMITS.maxRooms) return { error: `A plan can have up to ${PLAN_LIMITS.maxRooms} rooms.` };

  const rooms: PlanRoom[] = [];
  for (const r of p.rooms as Partial<PlanRoom>[]) {
    const x = int(r.x), y = int(r.y), w = int(r.w), h = int(r.h);
    const name = typeof r.name === "string" ? r.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
    if (!name) return { error: "Every room needs a name." };
    if (!(w >= 1 && h >= 1 && x >= 0 && y >= 0 && x + w <= cols && y + h <= rows)) return { error: `"${name}" goes outside the grid.` };
    const sceneId = r.sceneId === null || r.sceneId === undefined ? null : int(r.sceneId);
    if (sceneId !== null && !sceneIds.has(sceneId)) return { error: `"${name}" is linked to a room that isn't in the tour.` };
    rooms.push({
      id: typeof r.id === "string" && /^[\w-]{1,24}$/.test(r.id) ? r.id : `r${rooms.length + 1}`,
      name, type: typeof r.type === "string" ? r.type.slice(0, 20) : "other", sceneId, x, y, w, h,
    });
  }
  return { plan: { cellFt, cols, rows, rooms } };
}

// "12 × 10 ft"
export function roomSize(r: PlanRoom, cellFt: number): string {
  return `${r.w * cellFt} × ${r.h * cellFt} ft`;
}

// Total of the sketched rooms in sq ft (rough, rooms may overlap).
export function sketchedArea(plan: FloorPlan): number {
  return plan.rooms.reduce((n, r) => n + r.w * r.h * plan.cellFt * plan.cellFt, 0);
}

// A starting layout: the tour's rooms placed in two columns, so the owner only has to drag and resize.
export function starterPlan(rooms: { sceneId: number; name: string; type: string }[]): FloorPlan {
  const plan = emptyPlan();
  let y = 0;
  rooms.slice(0, PLAN_LIMITS.maxRooms).forEach((r, i) => {
    const big = r.type === "living" || r.type === "bedroom";
    const w = big ? 6 : 4, h = big ? 5 : 3;
    const x = i % 2 === 0 ? 0 : 8;
    if (i % 2 === 0 && i > 0) y += 6;
    plan.rooms.push({ id: `r${i + 1}`, name: r.name, type: r.type, sceneId: r.sceneId, x, y: Math.min(y, plan.rows - h), w, h });
  });
  return plan;
}
