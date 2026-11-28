// Browser-side upload queue for captured files.
// Every shot is saved in IndexedDB first, so closing the tab, losing signal or a phone restart loses nothing.
// Files go up one at a time in small chunks; after any break, the server says where to continue.

export type QueueItem = {
  clientId: string;
  listingId: number;
  sceneId: number;
  kind: "photo" | "spin_frame" | "video";
  mime: string;
  blob: Blob;
  seq: number | null;
  proof: Record<string, unknown>;
  uploadId?: string;
  received: number;
  state: "queued" | "uploading" | "done" | "failed";
  error?: string;
  createdAt: number;
};

export type QueueSummary = {
  pending: number; // files not yet fully on the server
  bytesLeft: number;
  failed: QueueItem[];
  perScene: Record<number, number>; // pending files per room
  paused: string | null; // why uploads are paused, if they are
  active: boolean;
  loaded: boolean; // false until saved shots from an earlier visit have been read
};

const DB_NAME = "dwaar-capture";
const STORE = "items";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "clientId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

const save = (item: QueueItem) => withStore("readwrite", (s) => s.put(item));
const remove = (clientId: string) => withStore("readwrite", (s) => s.delete(clientId));
const loadAll = () => withStore<QueueItem[]>("readonly", (s) => s.getAll() as IDBRequest<QueueItem[]>);

export function newClientId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return "c" + Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 22);
}

async function sha256Hex(blob: Blob): Promise<string | undefined> {
  if (blob.size > 25 * 1024 * 1024 || !crypto.subtle) return undefined; // big videos: skip, the size check still applies
  const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

type Conn = { type?: string; saveData?: boolean };
const connection = (): Conn | undefined => (navigator as unknown as { connection?: Conn }).connection;

export class UploadQueue {
  private items: QueueItem[] = [];
  private running = false;
  private stopped = false;
  private wake: (() => void) | null = null;
  private pausedReason: string | null = null;
  private loaded = false;
  wifiOnly = false;

  constructor(private listingId: number, private onChange: (s: QueueSummary) => void) {}

  // Loads anything left from an earlier visit and starts uploading.
  async start() {
    try {
      const all = await loadAll();
      this.items = all.filter((i) => i.listingId === this.listingId && i.state !== "done");
    } catch {
      this.items = [];
    }
    this.loaded = true;
    this.notify();
    window.addEventListener("online", this.kick);
    void this.loop();
  }

  stop() {
    this.stopped = true;
    window.removeEventListener("online", this.kick);
    this.kick();
  }

  // Saves a new shot locally, then queues it for upload.
  async add(item: Omit<QueueItem, "received" | "state" | "createdAt" | "clientId"> & { clientId?: string }) {
    const full: QueueItem = { ...item, clientId: item.clientId ?? newClientId(), received: 0, state: "queued", createdAt: Date.now() };
    try {
      await save(full);
    } catch {
      // Private mode or full storage: keep it in memory only.
    }
    this.items.push(full);
    this.notify();
    this.kick();
    return full.clientId;
  }

  // Drops a file that failed or that the owner no longer wants.
  async discard(clientId: string) {
    this.items = this.items.filter((i) => i.clientId !== clientId);
    await remove(clientId).catch(() => {});
    this.notify();
  }

  // Tries failed files again.
  retryFailed() {
    for (const i of this.items) if (i.state === "failed") { i.state = "queued"; i.error = undefined; }
    this.notify();
    this.kick();
  }

  setWifiOnly(on: boolean) {
    this.wifiOnly = on;
    this.kick();
  }

  summary(): QueueSummary {
    const open = this.items.filter((i) => i.state !== "done");
    const perScene: Record<number, number> = {};
    for (const i of open) if (i.state !== "failed") perScene[i.sceneId] = (perScene[i.sceneId] ?? 0) + 1;
    return {
      pending: open.filter((i) => i.state !== "failed").length,
      bytesLeft: open.reduce((n, i) => n + (i.state === "failed" ? 0 : i.blob.size - i.received), 0),
      failed: open.filter((i) => i.state === "failed"),
      perScene,
      paused: this.pausedReason,
      active: this.running,
      loaded: this.loaded,
    };
  }

  private notify() {
    this.onChange(this.summary());
  }

  private kick = () => {
    this.wake?.();
    this.wake = null;
    if (!this.running && !this.stopped) void this.loop();
  };

  private sleep(ms: number) {
    return new Promise<void>((resolve) => {
      const t = setTimeout(() => { this.wake = null; resolve(); }, ms);
      this.wake = () => { clearTimeout(t); resolve(); };
    });
  }

  private async loop() {
    if (this.running) return;
    this.running = true;
    let backoff = 2000;
    while (!this.stopped) {
      const next = this.items.find((i) => i.state === "queued" || i.state === "uploading");
      if (!next) break;
      const conn = connection();
      if (this.wifiOnly && conn?.type && conn.type !== "wifi" && conn.type !== "ethernet") {
        this.pausedReason = "Waiting for Wi-Fi (you chose Wi-Fi only).";
      } else if (!navigator.onLine) {
        this.pausedReason = "No internet. Your shots are saved on this phone and will upload when you're back online.";
      } else {
        this.pausedReason = null;
      }
      if (this.pausedReason) {
        this.notify();
        await this.sleep(15000);
        continue;
      }
      this.notify();
      try {
        await this.uploadOne(next);
        backoff = 2000;
      } catch (err) {
        if (err instanceof FatalUpload) {
          next.state = "failed";
          next.error = err.message;
          await save(next).catch(() => {});
        } else {
          // Network trouble: wait a little longer each time, up to 30 s.
          this.pausedReason = "Connection is weak. Retrying…";
          this.notify();
          await this.sleep(backoff);
          backoff = Math.min(backoff * 2, 30000);
        }
      }
      this.notify();
    }
    this.running = false;
    this.pausedReason = null;
    this.notify();
  }

  private async uploadOne(item: QueueItem) {
    item.state = "uploading";
    if (!item.uploadId) {
      const res = await fetch("/api/uploads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          listingId: item.listingId, sceneId: item.sceneId, clientId: item.clientId, kind: item.kind,
          mime: item.mime, bytes: item.blob.size, sha256: await sha256Hex(item.blob), seq: item.seq, proof: item.proof,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status >= 400 && res.status < 500) throw new FatalUpload(data.error || "This file can't be uploaded.");
      if (!res.ok) throw new Error("server");
      if (data.status === "failed") {
        // An earlier try failed for good on the server: send it as a fresh file.
        await remove(item.clientId).catch(() => {});
        item.clientId = newClientId();
        throw new Error("retry");
      }
      item.uploadId = data.uploadId;
      item.received = data.received;
      await save(item).catch(() => {});
      if (data.status === "complete") return this.finished(item);
    }
    const chunkSize = 512 * 1024;
    while (item.received < item.blob.size) {
      const chunk = item.blob.slice(item.received, item.received + chunkSize);
      const res = await fetch(`/api/uploads/${item.uploadId}`, {
        method: "PUT",
        headers: { "upload-offset": String(item.received), "content-type": "application/octet-stream" },
        body: chunk,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && typeof data.received === "number") {
        item.received = data.received; // the server tells us where to continue
      } else if (res.status === 404 || res.status === 410) {
        item.uploadId = undefined; // start this file again
        item.received = 0;
        return;
      } else if (res.status === 401) {
        throw new FatalUpload("You were logged out. Log in again to finish uploading.");
      } else if (res.status >= 400 && res.status < 500) {
        throw new FatalUpload(data.error || "This file can't be uploaded.");
      } else if (!res.ok) {
        throw new Error("server");
      } else {
        item.received = data.received;
        if (data.status === "complete") break;
      }
      await save(item).catch(() => {});
      this.notify();
    }
    return this.finished(item);
  }

  private async finished(item: QueueItem) {
    item.state = "done";
    item.received = item.blob.size;
    this.items = this.items.filter((i) => i !== item);
    await remove(item.clientId).catch(() => {});
  }
}

class FatalUpload extends Error {}
