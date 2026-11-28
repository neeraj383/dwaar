"use client";
import { useState } from "react";

type Row = {
  line: number; ok: boolean; errors: string[]; warnings: string[];
  preview: { owner: string; locality: string; home: string; rent: string };
};
type Check = { rows: Row[]; missingColumns: string[]; unknownColumns: string[]; tooMany: boolean };
type Result = { batch: number; imported: number; skipped: number; newOwners: number };

// Choose or paste a CSV, check every row, then import the good ones as drafts.
export function ImportForm() {
  const [csv, setCsv] = useState("");
  const [filename, setFilename] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [permission, setPermission] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(body: object) {
    const res = await fetch("/api/admin/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ error: "Network problem. Please try again." }));
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    return data;
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 2_000_000) {
      setError("That file is too big. Split it into files under 2 MB.");
      return;
    }
    setFilename(file.name);
    setCsv(await file.text());
    setCheck(null);
    setResult(null);
  }

  async function runCheck() {
    setError("");
    setResult(null);
    setBusy(true);
    try {
      setCheck(await post({ csv, filename, dryRun: true }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runImport() {
    setError("");
    setBusy(true);
    try {
      setResult(await post({ csv, filename, dryRun: false, permission }));
      setCheck(null);
      setCsv("");
      setPermission(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const good = check?.rows.filter((r) => r.ok).length ?? 0;

  return (
    <div className="card card-pad stack">
      <label className="field">
        <span>CSV file</span>
        <input className="input" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      <label className="field">
        <span>…or paste the rows (with the header line)</span>
        <textarea className="input" style={{ minHeight: 110, fontFamily: "ui-monospace, Consolas, monospace", fontSize: "0.85rem" }} value={csv}
          onChange={(e) => { setCsv(e.target.value); setFilename(null); setCheck(null); }} />
      </label>
      <button className="btn btn-secondary" onClick={runCheck} disabled={busy || !csv.trim()}>{busy && !check ? "Checking…" : "Check the file"}</button>

      {error ? <div className="banner banner-warn" role="alert">{error}</div> : null}

      {result ? (
        <div className="banner banner-ok" role="status">
          <div>
            <b>Imported {result.imported} home{result.imported === 1 ? "" : "s"} as drafts</b> (import #{result.batch}).
            {result.newOwners ? ` ${result.newOwners} new owner account${result.newOwners === 1 ? "" : "s"} created.` : ""}
            {result.skipped ? ` ${result.skipped} row${result.skipped === 1 ? "" : "s"} skipped.` : ""}
            <div className="small" style={{ marginTop: 4 }}>Let each owner know they can log in with their phone number to check and submit.</div>
          </div>
        </div>
      ) : null}

      {check ? (
        check.missingColumns.length ? (
          <div className="banner banner-warn">The file is missing these columns: {check.missingColumns.join(", ")}. Download the template to see the layout.</div>
        ) : (
          <div className="stack">
            <p style={{ margin: 0 }}>
              <b>{good} ready</b> · {check.rows.length - good} with problems
              {check.tooMany ? " · only the first 500 rows were read" : ""}
              {check.unknownColumns.length ? ` · ignored columns: ${check.unknownColumns.join(", ")}` : ""}
            </p>
            <div className="table-wrap" style={{ maxHeight: 360, overflowY: "auto", border: "1px solid var(--line)", borderRadius: 10 }}>
              <table className="data">
                <thead><tr><th>Line</th><th>Owner</th><th>Home</th><th>Rent</th><th>Check</th></tr></thead>
                <tbody>
                  {check.rows.map((r) => (
                    <tr key={r.line}>
                      <td>{r.line}</td>
                      <td>{r.preview.owner}</td>
                      <td>{r.preview.home} · {r.preview.locality}</td>
                      <td>{r.preview.rent}</td>
                      <td>
                        {r.ok ? <span className="chip chip-verified">Ready</span> : <span className="error-text small">{r.errors.join("; ")}</span>}
                        {r.warnings.length ? <div className="muted tiny">{r.warnings.join("; ")}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {good ? (
              <>
                <label className="check">
                  <input type="checkbox" checked={permission} onChange={(e) => setPermission(e.target.checked)} />
                  <span>I confirm every owner in this file agreed to be listed on our app and to be contacted by our team. None of these rows were copied from another website.</span>
                </label>
                <button className="btn btn-primary" onClick={runImport} disabled={busy || !permission}>
                  {busy ? "Importing…" : `Import ${good} home${good === 1 ? "" : "s"} as drafts`}
                </button>
              </>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  );
}
