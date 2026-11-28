import type { Insights } from "@/lib/insights";
import { dayLabel } from "@/lib/time";

const duration = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim() : `${s} s`);

// The owner's numbers for one home: how many renters looked, toured, saved, asked and booked.
// A tiny CSS bar chart shows views and tour opens over the last 14 days.
export function InsightsCard({ stats: s }: { stats: Insights }) {
  const max = Math.max(1, ...s.daily.map((d) => d.views));
  const tiles = [
    { label: "Views", value: s.views.d7, sub: `${s.views.d30} in 30 days` },
    { label: "Tour opens", value: s.tourOpens.d7, sub: `${s.tourOpens.d30} in 30 days` },
    { label: "Time in tour", value: s.avgTourSeconds ? duration(s.avgTourSeconds) : "–", sub: "average per renter" },
    { label: "Saved", value: s.saves, sub: "renters shortlisted it" },
    { label: "Chats", value: s.chats.d7, sub: `${s.chats.all} in total` },
    { label: "Visit requests", value: s.visitRequests.d7, sub: `${s.visitRequests.all} in total · ${s.visitsConfirmed} confirmed` },
  ];
  return (
    <div className="card card-pad stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Insights</h2>
        <span className="small muted">Last 7 days</span>
      </div>
      <dl className="stat-grid">
        {tiles.map((t) => (
          <div key={t.label}>
            <dt>{t.label}</dt>
            <dd>{t.value}</dd>
            <span className="tiny muted">{t.sub}</span>
          </div>
        ))}
      </dl>
      <figure className="bars" aria-label="Views and tour opens per day, last 14 days">
        <div className="bars-row">
          {s.daily.map((d) => (
            <div key={d.day} className="bar" title={`${dayLabel(d.day)}: ${d.views} views, ${d.opens} tour opens`}>
              <span className="bar-views" style={{ height: `${(d.views / max) * 100}%` }} />
              <span className="bar-opens" style={{ height: `${(Math.min(d.opens, d.views || d.opens) / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <figcaption className="tiny muted row" style={{ justifyContent: "space-between" }}>
          <span>{dayLabel(s.daily[0].day)}</span>
          <span><i className="key key-views" /> Views <i className="key key-opens" /> Tour opens</span>
          <span>Today</span>
        </figcaption>
      </figure>
      {s.views.d7 >= 20 && s.visitRequests.d7 === 0 ? (
        <p className="small" style={{ margin: 0 }}>Lots of renters look but nobody books yet. Adding more visit times or a verified tour usually helps.</p>
      ) : null}
      <p className="tiny muted" style={{ margin: 0 }}>Each renter counts once a day. Your own visits to the page aren&apos;t counted.</p>
    </div>
  );
}
