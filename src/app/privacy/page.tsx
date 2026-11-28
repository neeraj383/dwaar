export const metadata = { title: "Privacy notice" };

// Plain-language privacy notice written for India's DPDP Act 2023. DRAFT: needs a lawyer's review before launch.
export default function Privacy() {
  return (
    <div className="wrap page">
      <article className="narrow" style={{ maxWidth: 680 }}>
        <p className="chip chip-warn">Draft · to be reviewed by a lawyer before launch</p>
        <h1 style={{ fontSize: "1.8rem", marginTop: 12 }}>Privacy notice</h1>
        <p className="muted">In plain words: what we collect, why, and what you can ask us to do.</p>

        <h2>What we collect</h2>
        <ul>
          <li><b>Your mobile number</b>, to log you in with a one-time code.</li>
          <li><b>Your name and language</b>, so people know who they're talking to and the app speaks your language.</li>
          <li><b>For owners: home details, photos and videos</b>, with the time, place and phone they were captured on. This is how we show a "Verified tour" badge.</li>
          <li><b>Chats, visit requests and reports</b> you make in the app.</li>
        </ul>

        <h2>What we don't do</h2>
        <ul>
          <li>We don't show your phone number to other people. Chats go through the app.</li>
          <li>We don't show an owner's exact address until the owner confirms a visit.</li>
          <li>We don't sell your data.</li>
        </ul>

        <h2>How we protect it</h2>
        <p>
          Raw videos and documents are kept in private storage and shared only through short-lived links. Faces are
          blurred in tours. Login codes and sessions are stored only in scrambled (hashed) form. Data is stored in India.
        </p>

        <h2>Your rights</h2>
        <ul>
          <li><b>See your data:</b> download it any time from <a href="/account">Your account</a>.</li>
          <li><b>Correct it:</b> edit your profile and listings yourself.</li>
          <li><b>Delete it:</b> ask us to erase your account and data.</li>
          <li><b>Withdraw consent:</b> stop using the app and ask us to delete your data.</li>
          <li><b>Complain:</b> write to our grievance officer, then to the Data Protection Board of India if you're not satisfied.</li>
        </ul>
      </article>
    </div>
  );
}
