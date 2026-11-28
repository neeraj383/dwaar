import "@/app/capture.css";
import { ShieldCheck } from "@/components/Icons";
import { LogoMark } from "@/components/Logo";
import { ScamBanner } from "@/components/ScamBanner";
import { rupees, rupeesShort } from "@/lib/money";

export const metadata = { title: "Design system" };

const COLOURS: [string, string, string][] = [
  ["--bg", "#fdf8ef", "Warm cream: page background (the 60%)"],
  ["--surface", "#ffffff", "Cards and sheets"],
  ["--surface-2", "#f6efe1", "Deeper cream: tinted boxes, inputs"],
  ["--line", "#ece3d2", "Borders"],
  ["--ink", "#1c1b29", "Indigo-black: main text"],
  ["--ink-2", "#4a4858", "Secondary text"],
  ["--gold", "#f29f05", "Saffron: button fills with dark text (7.9:1), the logo (never text on cream)"],
  ["--brand", "#2b2f7a", "Indigo: links, focus, chips (white 11.7:1)"],
  ["--header", "#2b2f7a", "Indigo: the header and dark bands"],
  ["--terracotta", "#d64545", "The heart"],
  ["--verified", "#1f7a3a", "Only the Verified badge, always with a tick"],
  ["--warn-ink", "#7a5300", "Warnings"],
  ["--danger", "#b42318", "Errors, reports"],
];

// A living style guide: every token and component in one place, for designers and developers.
export default function DesignPage() {
  return (
    <div className="wrap page stack">
      <div className="row"><LogoMark size={48} /><h1 style={{ margin: 0 }}>Design system</h1></div>
      <p className="muted">
        Teal for trust, brass for premium, terracotta for warmth, on warm cream. Green appears only for "verified".
        Designed in Figma ("Dwaar — Design system &amp; key screens"). Built for budget Android phones at 360–390px first.
      </p>

      <h2>Colour</h2>
      <div className="swatch-grid">
        {COLOURS.map(([name, hex, use]) => (
          <div key={name} className="swatch">
            <div style={{ background: hex }} />
            <p><b>{name}</b><br />{hex}<br /><span className="muted">{use}</span></p>
          </div>
        ))}
      </div>

      <h2>Type</h2>
      <div className="card card-pad stack">
        {/* A sample of the page-title style (the page itself has one real h1). */}
        <p className="h1-sample" style={{ margin: 0 }}>Fraunces heading</p>
        <h2 style={{ margin: 0 }}>Section heading</h2>
        <p style={{ margin: 0 }}>Inter body text at 16px, tabular numbers for money: {rupees(42000)} · {rupees(1850000)} · {rupeesShort(1850000)}</p>
      </div>

      <h2>Buttons</h2>
      <div className="row">
        <button className="btn btn-primary">Primary</button>
        <button className="btn btn-secondary">Secondary</button>
        <button className="btn btn-ghost">Ghost</button>
        <button className="btn btn-whatsapp">Share on WhatsApp</button>
        <button className="btn btn-danger">Report</button>
        <button className="btn btn-primary" disabled>Disabled</button>
      </div>

      <h2>Chips</h2>
      <div className="row">
        <span className="chip chip-verified"><ShieldCheck size={14} /> Verified tour · 3 days ago</span>
        <span className="chip chip-brand">Family</span>
        <span className="chip">Car parking</span>
        <span className="chip chip-warn">Paused</span>
        <span className="chip chip-danger">Reported</span>
      </div>

      <h2>Banners</h2>
      <ScamBanner />
      <div className="banner banner-info">Your exact address stays hidden until you confirm a visit.</div>
      <div className="banner banner-ok">Saved.</div>

      <h2>Form</h2>
      <div className="card card-pad stack" style={{ maxWidth: 420 }}>
        <label className="field"><span>Mobile number</span>
          <div className="input-prefix"><b>+91</b><input className="input" placeholder="98450 12345" /></div>
        </label>
        <label className="field"><span>Locality</span>
          <select className="select"><option>Koramangala</option></select>
        </label>
        <label className="check"><input type="checkbox" /> <span>Pets allowed</span></label>
      </div>
    </div>
  );
}
