import { Warning } from "./Icons";

// The safety reminder shown on listing pages and in chats.
export function ScamBanner() {
  return (
    <div className="banner banner-warn" role="note">
      <Warning size={22} />
      <div>
        <b>Never pay a token amount before you visit.</b> Genuine owners on this app will meet you at
        the home first. If anyone asks for money upfront, please report the listing.
      </div>
    </div>
  );
}
