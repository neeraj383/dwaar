import Link from "next/link";
import { GRADE_WORDS, type ListingScore } from "@/lib/listingScore";

// The listing quality score (Part 13). A compact badge for lists, and a card with every part, its points and tips.

export function ScoreBadge({ score }: { score: ListingScore }) {
  const pct = score.total;
  return (
    <span className={`score-badge grade-${score.grade}`} aria-label={`Listing score ${score.total} out of 100, ${GRADE_WORDS[score.grade]}`}>
      <svg viewBox="0 0 36 36" width="40" height="40" aria-hidden="true">
        <circle cx="18" cy="18" r="15.5" className="score-track" />
        <circle cx="18" cy="18" r="15.5" className="score-arc" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} transform="rotate(-90 18 18)" />
      </svg>
      <span className="score-num">{score.total}</span>
      <span className="score-word"><b>{score.grade}</b> {GRADE_WORDS[score.grade]}</span>
    </span>
  );
}

export function ScoreCard({ score, listingId }: { score: ListingScore; listingId: number }) {
  return (
    <section className="card card-pad stack score-card" aria-labelledby={`score-${listingId}`}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2 id={`score-${listingId}`} style={{ fontSize: "1.15rem", margin: 0 }}>Listing score</h2>
          <p className="small muted" style={{ margin: 0 }}>How complete and trustworthy renters will find this home.</p>
        </div>
        <ScoreBadge score={score} />
      </div>
      <ul className="score-parts">
        {score.parts.map((p) => (
          <li key={p.key}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <b>{p.label}</b>
              <span className="small">{p.points} / {p.max}</span>
            </div>
            <span className="score-bar" aria-hidden="true"><span style={{ width: `${(p.points / p.max) * 100}%` }} /></span>
            {p.note ? <span className="small muted">{p.note}</span> : null}
            {p.tips.length ? (
              <ul className="score-tips">
                {p.tips.map((t) => <li key={t.text}><span className="score-gain">+{t.gain}</span> {t.text}</li>)}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      {score.topTips.length ? (
        <p className="small" style={{ margin: 0 }}>
          Biggest gain next: <b>{score.topTips[0].text}</b> <Link href={`/owner/listings/${listingId}/edit`}>Edit details</Link>
        </p>
      ) : <p className="small" style={{ margin: 0 }}>Everything a renter needs is here. Keep replying quickly and confirming it&apos;s available.</p>}
    </section>
  );
}
