export const metadata = { title: "Terms" };

// Short terms of use. DRAFT: needs a lawyer's review before launch.
export default function Terms() {
  return (
    <div className="wrap page">
      <article className="narrow" style={{ maxWidth: 680 }}>
        <p className="chip chip-warn">Draft · to be reviewed by a lawyer before launch</p>
        <h1 style={{ fontSize: "1.8rem", marginTop: 12 }}>Terms of use</h1>
        <h2>For everyone</h2>
        <ul>
          <li>Be honest. Don't pretend to be someone else, and don't post homes you can't rent out.</li>
          <li>Never ask for or pay a token amount, deposit or "visit fee" before an in-person visit.</li>
          <li>We can remove listings or accounts that break these rules or get repeated reports.</li>
        </ul>
        <h2>For owners</h2>
        <ul>
          <li>You must own the home or have the owner's permission to rent it out.</li>
          <li>Shoot tours yourself, inside the app, at the home. Tours imported from elsewhere don't get the verified badge.</li>
          <li>Keep your listing up to date. We'll ask every 7 days if it's still available, and pause it if you don't reply.</li>
        </ul>
        <h2>What we are</h2>
        <p>
          We're a place for owners and renters to find each other. We're not a party to your rental agreement and we
          don't collect rent or deposits.
        </p>
      </article>
    </div>
  );
}
