"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LMap } from "leaflet";

type Pin = { id: number; lat: number; lng: number; monthly: number; bhk: number; verified: boolean; title: string };
type Props = { pins: Pin[]; centre: { lat: number; lng: number } | null };

const short = (n: number) => (n >= 1_00_000 ? `₹${+(n / 1_00_000).toFixed(1)}L` : `₹${Math.round(n / 1000)}k`);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Map of results with price pins at each home's APPROXIMATE location.
// Pins close together on screen merge into a numbered bubble; tap it to zoom in.
export function ResultsMap({ pins, centre }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((leaflet) => {
      if (cancelled || !box.current || map.current) return;
      L.current = leaflet;
      const m = leaflet.map(box.current, { zoomControl: true });
      leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(m);
      layer.current = leaflet.layerGroup().addTo(m);
      map.current = m;
      fit();
      m.on("zoomend moveend", draw);
      draw();
      // The map may start hidden (list view on phones). When it appears or changes size, measure again and re-fit.
      let lastW = 0;
      ro = new ResizeObserver(() => {
        const w = box.current?.clientWidth ?? 0;
        if (!w || w === lastW) return;
        lastW = w;
        m.invalidateSize();
        fit();
        draw();
      });
      ro.observe(box.current);
    });
    let ro: ResizeObserver | null = null;
    return () => {
      cancelled = true;
      ro?.disconnect();
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current) return;
    fit();
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins]);

  function fit() {
    const m = map.current, leaflet = L.current;
    if (!m || !leaflet) return;
    if (pins.length) m.fitBounds(leaflet.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])).pad(0.2), { maxZoom: 15 });
    else m.setView(centre ? [centre.lat, centre.lng] : [12.9716, 77.5946], 12);
  }

  // Groups pins that would overlap at this zoom (within about 44 px).
  function draw() {
    const m = map.current, leaflet = L.current, g = layer.current;
    if (!m || !leaflet || !g) return;
    g.clearLayers();
    const groups: { x: number; y: number; items: Pin[] }[] = [];
    for (const p of pins) {
      const pt = m.latLngToLayerPoint([p.lat, p.lng]);
      const hit = groups.find((c) => Math.abs(c.x - pt.x) < 44 && Math.abs(c.y - pt.y) < 30);
      if (hit) hit.items.push(p);
      else groups.push({ x: pt.x, y: pt.y, items: [p] });
    }
    for (const c of groups) {
      const latlng = m.layerPointToLatLng([c.x, c.y]);
      if (c.items.length === 1) {
        const p = c.items[0];
        const icon = leaflet.divIcon({ className: "", html: `<span class="price-pin ${p.verified ? "v" : ""}">${short(p.monthly)}</span>`, iconSize: [64, 30], iconAnchor: [32, 30] });
        leaflet.marker(latlng, { icon, title: p.title, keyboard: true })
          .bindPopup(`<a class="pin-pop" href="/listing/${p.id}"><b>${esc(p.title)}</b><br>${short(p.monthly)}/month${p.verified ? " · Verified tour" : ""}</a>`)
          .addTo(g);
      } else {
        const icon = leaflet.divIcon({ className: "", html: `<span class="cluster-pin">${c.items.length}</span>`, iconSize: [40, 40], iconAnchor: [20, 20] });
        leaflet.marker(latlng, { icon, title: `${c.items.length} homes`, keyboard: true })
          .on("click", () => m.fitBounds(leaflet.latLngBounds(c.items.map((p) => [p.lat, p.lng] as [number, number])).pad(0.3), { maxZoom: 17 }))
          .addTo(g);
      }
    }
  }

  return (
    <div>
      <div ref={box} className="results-map" role="region" aria-label="Map of homes. Pins show monthly cost at the approximate location." />
      <p className="tiny muted" style={{ marginTop: 4 }}>Pins show the area, not the exact home. Owners share the address once a visit is confirmed.</p>
    </div>
  );
}
