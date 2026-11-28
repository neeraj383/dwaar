"use client";
import { useRef, useState } from "react";
import { roomSize, sketchedArea, type FloorPlan, type PlanRoom } from "@/lib/floorPlan";

// Read-only floor plan for renters. Tapping a room that has a tour jumps the tour there.
export function FloorPlanView({ plan, onRoom }: { plan: FloorPlan; onRoom?: (sceneId: number) => void }) {
  return (
    <div>
      <Grid plan={plan}>
        {plan.rooms.map((r) => (
          <button key={r.id} className="fp-room view" style={place(r, plan)} disabled={!r.sceneId || !onRoom}
            onClick={() => r.sceneId && onRoom?.(r.sceneId)} aria-label={`${r.name}, about ${roomSize(r, plan.cellFt)}${r.sceneId ? ". Open in the tour" : ""}`}>
            <b>{r.name}</b>
            <span className="muted">{roomSize(r, plan.cellFt)}</span>
          </button>
        ))}
      </Grid>
      <p className="tiny muted" style={{ marginTop: 6 }}>Sketch by the owner, sizes are approximate. Each square is {plan.cellFt} ft.</p>
    </div>
  );
}

type EditorProps = {
  initial: FloorPlan;
  tourRooms: { sceneId: number; name: string; type: string }[];
  onSave: (plan: FloorPlan) => Promise<string | null>; // returns an error message or null
};

// Owner editor: drag a room to move it, drag its gold corner to resize, tap to edit its name.
export function FloorPlanEditor({ initial, tourRooms, onSave }: EditorProps) {
  const [plan, setPlan] = useState(initial);
  const [sel, setSel] = useState<string | null>(initial.rooms[0]?.id ?? null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const op = useRef<{ id: string; mode: "move" | "resize"; x: number; y: number; orig: PlanRoom } | null>(null);

  const room = plan.rooms.find((r) => r.id === sel) ?? null;
  const update = (id: string, patch: Partial<PlanRoom>) =>
    setPlan((p) => ({ ...p, rooms: p.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));

  function cellSize() {
    const w = grid.current?.clientWidth ?? 320;
    return w / plan.cols;
  }
  function start(e: React.PointerEvent, r: PlanRoom, mode: "move" | "resize") {
    e.stopPropagation();
    e.preventDefault(); // no text selection or page scroll while dragging
    capture(e);
    setSel(r.id);
    (e.currentTarget as HTMLElement).closest<HTMLElement>(".fp-room")?.focus();
    op.current = { id: r.id, mode, x: e.clientX, y: e.clientY, orig: r };
  }
  function move(e: React.PointerEvent) {
    const o = op.current;
    if (!o) return;
    const c = cellSize();
    const dx = Math.round((e.clientX - o.x) / c), dy = Math.round((e.clientY - o.y) / c);
    if (o.mode === "move") {
      update(o.id, {
        x: Math.max(0, Math.min(plan.cols - o.orig.w, o.orig.x + dx)),
        y: Math.max(0, Math.min(plan.rows - o.orig.h, o.orig.y + dy)),
      });
    } else {
      update(o.id, {
        w: Math.max(1, Math.min(plan.cols - o.orig.x, o.orig.w + dx)),
        h: Math.max(1, Math.min(plan.rows - o.orig.y, o.orig.h + dy)),
      });
    }
  }
  function addRoom(name: string, type: string, sceneId: number | null) {
    const id = `r${Date.now().toString(36)}`;
    setPlan((p) => ({ ...p, rooms: [...p.rooms, { id, name, type, sceneId, x: 0, y: 0, w: 4, h: 3 }] }));
    setSel(id);
  }
  async function save() {
    setSaving(true);
    setMsg(null);
    const err = await onSave(plan);
    setSaving(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: "Floor plan saved." });
  }

  const unplaced = tourRooms.filter((t) => !plan.rooms.some((r) => r.sceneId === t.sceneId));
  return (
    <div className="stack">
      <Grid plan={plan} ref={grid} onPointerMove={move} onPointerUp={() => (op.current = null)} onPointerDown={() => setSel(null)}>
        {plan.rooms.map((r) => (
          <div key={r.id} className={`fp-room ${sel === r.id ? "sel" : ""}`} style={place(r, plan)}
            onPointerDown={(e) => start(e, r, "move")} role="button" tabIndex={0} aria-label={`${r.name}, ${roomSize(r, plan.cellFt)}. Drag to move.`}
            onKeyDown={(e) => {
              const k = e.key, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
              if (!d) return;
              e.preventDefault();
              if (e.shiftKey) update(r.id, { w: Math.max(1, Math.min(plan.cols - r.x, r.w + d[0])), h: Math.max(1, Math.min(plan.rows - r.y, r.h + d[1])) });
              else update(r.id, { x: Math.max(0, Math.min(plan.cols - r.w, r.x + d[0])), y: Math.max(0, Math.min(plan.rows - r.h, r.y + d[1])) });
            }}>
            <b>{r.name}</b>
            <span className="muted">{roomSize(r, plan.cellFt)}</span>
            <span className="fp-handle" onPointerDown={(e) => start(e, r, "resize")} aria-hidden="true" />
          </div>
        ))}
      </Grid>
      <p className="tiny muted" style={{ margin: 0 }}>
        Drag a room to move it; drag its gold corner to resize. Keyboard: arrows move, Shift + arrows resize. Each square is {plan.cellFt} ft · sketched area about {sketchedArea(plan).toLocaleString("en-IN")} sq ft.
      </p>

      {room ? (
        <div className="card card-pad stack">
          <div className="grid-2">
            <label className="field"><span>Room name</span>
              <input className="input" value={room.name} maxLength={40} onChange={(e) => update(room.id, { name: e.target.value })} />
            </label>
            <label className="field"><span>Opens in the tour as</span>
              <select className="select" value={room.sceneId ?? ""} onChange={(e) => update(room.id, { sceneId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Not in the tour</option>
                {tourRooms.map((t) => <option key={t.sceneId} value={t.sceneId}>{t.name}</option>)}
              </select>
            </label>
          </div>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="small muted">About {roomSize(room, plan.cellFt)}</span>
            <button className="btn btn-danger btn-sm" onClick={() => { setPlan((p) => ({ ...p, rooms: p.rooms.filter((r) => r.id !== room.id) })); setSel(null); }}>Remove room</button>
          </div>
        </div>
      ) : null}

      <div className="quick">
        {unplaced.map((t) => <button key={t.sceneId} type="button" onClick={() => addRoom(t.name, t.type, t.sceneId)}>+ {t.name}</button>)}
        <button type="button" onClick={() => addRoom("Room", "other", null)}>+ Other space</button>
      </div>
      <label className="field" style={{ maxWidth: 240 }}><span>Each square is</span>
        <select className="select" value={plan.cellFt} onChange={(e) => setPlan((p) => ({ ...p, cellFt: Number(e.target.value) }))}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ft</option>)}
        </select>
      </label>
      {msg ? <div className={`banner ${msg.ok ? "banner-ok" : "banner-warn"}`} role="status">{msg.text}</div> : null}
      <button className="btn btn-primary btn-lg btn-block" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save floor plan"}</button>
    </div>
  );
}

// Keeps receiving the finger's moves even if it slides off the room. Some pointers can't be captured; that's fine.
function capture(e: React.PointerEvent) {
  try {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  } catch {
    /* moves still reach the grid by bubbling */
  }
}

function place(r: PlanRoom, plan: FloorPlan): React.CSSProperties {
  return {
    left: `${(r.x / plan.cols) * 100}%`, top: `${(r.y / plan.rows) * 100}%`,
    width: `${(r.w / plan.cols) * 100}%`, height: `${(r.h / plan.rows) * 100}%`,
  };
}

type GridProps = { plan: FloorPlan; children: React.ReactNode; ref?: React.Ref<HTMLDivElement> } & React.HTMLAttributes<HTMLDivElement>;

function Grid({ plan, children, ref, ...rest }: GridProps) {
  return (
    <div ref={ref} className="fp" {...rest}
      style={{ aspectRatio: `${plan.cols} / ${plan.rows}`, backgroundSize: `${100 / plan.cols}% ${100 / plan.rows}%` }}>
      {children}
    </div>
  );
}
