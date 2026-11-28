"use client";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Circle, Map as LMap, Marker } from "leaflet";

type Point = { lat: number; lng: number };
type Props = {
  pin: Point | null;            // exact point (private)
  blur: Point | null;           // approximate point renters will see
  centre: Point;                // where to start when there is no pin yet (the chosen locality)
  onPick: (p: Point) => void;
};

// A Leaflet map with OpenStreetMap tiles. Tap or drag to place the pin.
// The soft circle shows the area renters will see instead of the exact spot.
export function MapPicker({ pin, blur, centre, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const circle = useRef<Circle | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");

  // Load Leaflet only in the browser (it needs `window`).
  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((leaflet) => {
      if (cancelled || !box.current || map.current) return;
      L.current = leaflet;
      const start = pin ?? centre;
      const m = leaflet.map(box.current, { zoomControl: true }).setView([start.lat, start.lng], pin ? 16 : 14);
      leaflet
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        })
        .addTo(m);
      m.on("click", (e) => pickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng }));
      map.current = m;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
      circle.current = null;
    };
    // Set up once; later changes are handled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Move the pin when it changes.
  useEffect(() => {
    const leaflet = L.current, m = map.current;
    if (!ready || !leaflet || !m) return;
    if (!pin) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const icon = leaflet.divIcon({ className: "", html: '<div class="map-pin"></div>', iconSize: [28, 28], iconAnchor: [14, 28] });
      marker.current = leaflet.marker([pin.lat, pin.lng], { draggable: true, icon, keyboard: true, title: "Your home" }).addTo(m);
      marker.current.on("dragend", () => {
        const p = marker.current!.getLatLng();
        pickRef.current({ lat: p.lat, lng: p.lng });
      });
    } else {
      marker.current.setLatLng([pin.lat, pin.lng]);
    }
  }, [pin, ready]);

  // Show the approximate area renters will see.
  useEffect(() => {
    const leaflet = L.current, m = map.current;
    if (!ready || !leaflet || !m) return;
    circle.current?.remove();
    circle.current = blur
      ? leaflet.circle([blur.lat, blur.lng], { radius: 600, color: "#f29f05", weight: 1.5, fillColor: "#f29f05", fillOpacity: 0.12 }).addTo(m)
      : null;
  }, [blur, ready]);

  // Jump to a newly chosen locality when there is no pin yet.
  useEffect(() => {
    if (ready && !pin) map.current?.setView([centre.lat, centre.lng], 14);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centre.lat, centre.lng, ready]);

  function useMyLocation() {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError("This phone can't share its location. Tap the map instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        map.current?.setView([p.lat, p.lng], 17);
        pickRef.current(p);
      },
      () => {
        setLocating(false);
        setGeoError("We couldn't get your location. Allow location access, or tap the map instead.");
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="stack">
      <div ref={box} className="map-box" role="application" aria-label="Map. Tap to place your home's pin." />
      <div className="row" style={{ justifyContent: "space-between" }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={useMyLocation} disabled={locating}>
          {locating ? "Finding you…" : "I'm at the home: use my location"}
        </button>
        {blur ? (
          <span className="small muted">
            <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 5, background: "#f29f05", opacity: 0.6, marginRight: 6 }} />
            Renters see only this circle
          </span>
        ) : null}
      </div>
      {geoError ? <p className="error-text small" role="alert">{geoError}</p> : null}
    </div>
  );
}
