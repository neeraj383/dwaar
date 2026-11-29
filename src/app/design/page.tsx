import "@/app/capture.css";
import { ShieldCheck } from "@/components/Icons";
import { LogoMark } from "@/components/Logo";
import { ScamBanner } from "@/components/ScamBanner";
import { rupees, rupeesShort } from "@/lib/money";

export const metadata = { title: "Design system" };

const COLOURS: [string, string, string][] = [
  ["--bg", "#eef6f4", "Pale teal: the page (never plain white)"],
  ["--surface", "#fafdfc", "Cards and sheets"],
  ["--surface-2", "#e2f0ec", "Tinted boxes, inputs"],
  ["--line", "#d3e5e0", "Borders"],
  ["--ink", "#10302c", "Teal-black: main text"],
  ["--ink-2", "#3c5853", "Secondary text"],
  ["--brand", "#0a7066", "Moovin teal: buttons, links, focus, selected (white 6:1)"],
  ["--header", "#075e56", "Deep teal: the header, home band and footer"],
  ["--mint", "#7fe0d2", "Highlights on the deep teal only"],
  ["--gold", "#ffb547", "Marigold spark: the logo door, stars, small badges"],
  ["--terracotta", "#d64545", "The heart"],
  ["--verified", "#1b6e34", "Only the Verified badge, always with a tick"],
  ["--danger", "#a81f15", "Errors, reports"],
];

// A living style guide: every token and component in one place, for designers and developers.
export default function DesignPage() {
  return (
    <div className="wrap page stack">
      <div className="row"><LogoMark size={48} /><h1 style={{ margin: 0 }}>Design system</h1></div>
      <p className="muted">
        One brand colour, Moovin teal, with a tiny marigold spark, on a pale teal page. Green appears only for "verified".
        Manrope for headings, Inter for everything else, Noto Sans for Indian scripts. Line icons only, never emoji. Built for budget Android phones at 360–390px first.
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
        <p className="h1-sample" style={{ margin: 0 }}>Manrope heading</p>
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
