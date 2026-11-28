import { requireAdmin } from "@/lib/auth";
import { recentErrors } from "@/lib/errorLog";
import { sizeLabel, systemHealth } from "@/lib/systemHealth";
import { dateTimeIN } from "@/lib/time";
import { AdminNav } from "@/components/AdminNav";

export const dynamic = "force-dynamic";
export const metadata = { title: "System health" };

const SOURCE_LABEL = { server: "Server", client: "Browser", job: "Job" } as const;

function ago(ms: number | null): string {
  if (ms === null) return "not yet";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
}

function uptime(sec: number): string {
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  if (sec < 86_400) return `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min`;
  return `${Math.floor(sec / 86_400)} days`;
}

// How the app itself is doing: database, job queue, worker, disk, backups and recent errors. Operations and super-admins.
export default async function SystemPage() {
  const user = await requireAdmin("/admin/system", "jobs");
  const h = systemHealth();
  const errors = recentErrors(30);
  const workerOk = h.worker.lastTick !== null && Date.now() - h.worker.lastTick < 60_000;
  const failed = h.jobCounts.filter((j) => j.status === "failed").reduce((a, j) => a + j.n, 0);
  const waiting = h.jobCounts.filter((j) => j.status === "queued" || j.status === "running").reduce((a, j) => a + j.n, 0);
  const newestBackup = h.backups[0];
  const backupOld = !newestBackup || Date.now() - Date.parse(newestBackup.at) > 2 * 86_400_000;

  const tiles = [
    { n: workerOk ? "Running" : "Stopped", label: `Job worker · last beat ${ago(h.worker.lastTick)}`, bad: !workerOk },
    { n: h.database.integrity === "ok" ? "OK" : "Problem", label: `Database check · ${sizeLabel(h.database.bytes)}`, bad: h.database.integrity !== "ok" },
    { n: String(waiting), label: "Jobs waiting or running", bad: false },
    { n: String(failed), label: "Failed jobs", bad: failed > 0 },
    { n: String(h.errorsToday), label: "Errors in the last 24 h", bad: h.errorsToday > 0 },
    { n: newestBackup ? dateTimeIN(newestBackup.at) : "None", label: "Newest backup", bad: backupOld },
  ];

  return (
    <div className="wrap page stack">
      <h1 style={{ fontSize: "1.6rem", margin: 0 }}>System health</h1>
      <AdminNav current="system" role={user.admin_role} />

      <div className="tile-grid">
        {tiles.map((t) => (
          <div key={t.label} className={`card tile${t.bad ? " tile-bad" : ""}`}>
            <b>{t.n}</b>
            <span>{t.label}</span>
          </div>
        ))}
      </div>

      <section className="card card-pad stack" aria-labelledby="sys-server">
        <h2 id="sys-server" style={{ fontSize: "1.1rem", margin: 0 }}>Server</h2>
        <div className="table-wrap">
          <table className="data">
            <tbody>
              <tr><th scope="row">Running for</th><td>{uptime(h.uptimeSec)} · Node {h.node} · {h.memoryMb} MB memory</td></tr>
              <tr><th scope="row">Database</th><td>{sizeLabel(h.database.bytes)} + {sizeLabel(h.database.walBytes)} write log · {h.database.tables} tables · migration {h.database.migration}</td></tr>
              <tr><th scope="row">Owners&apos; uploads</th><td>{sizeLabel(h.disk.uploads.bytes)} in {h.disk.uploads.files} files</td></tr>
              <tr><th scope="row">Tour pictures and 3D</th><td>{sizeLabel(h.disk.tours.bytes)} in {h.disk.tours.files} files <span className="tiny muted">(checked {ago(h.disk.checkedAt)})</span></td></tr>
              <tr><th scope="row">Worker sweep</th><td>{ago(h.worker.lastSweep)}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="card card-pad stack" aria-labelledby="sys-jobs">
        <h2 id="sys-jobs" style={{ fontSize: "1.1rem", margin: 0 }}>Jobs</h2>
        {h.jobCounts.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Type</th><th>Status</th><th>How many</th></tr></thead>
              <tbody>
                {h.jobCounts.map((j) => <tr key={`${j.type}-${j.status}`}><td>{j.type}</td><td>{j.status}</td><td>{j.n}</td></tr>)}
              </tbody>
            </table>
          </div>
        ) : <p className="muted" style={{ margin: 0 }}>No jobs yet.</p>}
        {h.failedJobs.length ? (
          <>
            <h3 style={{ fontSize: "1rem", margin: 0 }}>Latest failures</h3>
            <ul className="account-list">
              {h.failedJobs.map((j) => (
                <li key={j.id}>
                  <div style={{ minWidth: 0 }}>
                    <b>#{j.id} {j.type}</b> <span className="tiny muted">· {j.attempts} tries · {dateTimeIN(j.updated_at)}</span>
                    {j.error ? <div className="small" style={{ overflowWrap: "anywhere" }}>{j.error.slice(0, 300)}</div> : null}
                  </div>
                </li>
              ))}
            </ul>
            <p className="small muted" style={{ margin: 0 }}>Retry tour jobs from Reports.</p>
          </>
        ) : null}
      </section>

      <section className="card card-pad stack" aria-labelledby="sys-errors">
        <h2 id="sys-errors" style={{ fontSize: "1.1rem", margin: 0 }}>Recent errors</h2>
        <p className="small muted" style={{ margin: 0 }}>Kept 30 days. Phone numbers and keys are removed before saving.</p>
        {errors.length ? (
          <ul className="account-list">
            {errors.map((e) => (
              <li key={e.id}>
                <div style={{ minWidth: 0 }}>
                  <b>{SOURCE_LABEL[e.source]}</b> <code style={{ overflowWrap: "anywhere" }}>{e.place}</code>
                  {e.count > 1 ? <span className="chip" style={{ marginLeft: 6 }}>×{e.count}</span> : null}
                  <div className="small" style={{ overflowWrap: "anywhere" }}>{e.message}</div>
                  <div className="tiny muted">{dateTimeIN(e.last_at)}{e.count > 1 ? ` · first ${dateTimeIN(e.first_at)}` : ""}</div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="muted" style={{ margin: 0 }}>No errors recorded.</p>}
      </section>

      <section className="card card-pad stack" aria-labelledby="sys-backups">
        <h2 id="sys-backups" style={{ fontSize: "1.1rem", margin: 0 }}>Backups</h2>
        {h.backups.length ? (
          <ul className="account-list">
            {h.backups.map((b) => <li key={b.name}><span><b>{b.name}</b> <span className="tiny muted">· {sizeLabel(b.bytes)} · {dateTimeIN(b.at)}</span></span></li>)}
          </ul>
        ) : <p className="muted" style={{ margin: 0 }}>No backups on this computer yet. Run <code>npm run backup</code>.</p>}
        {backupOld && h.backups.length ? <p className="small" style={{ margin: 0 }}>The newest backup is over 2 days old. Run <code>npm run backup</code>.</p> : null}
      </section>
    </div>
  );
}
