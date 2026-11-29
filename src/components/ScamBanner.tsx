import { Warning } from "./Icons";
import { getT } from "@/lib/i18n/server";

// The safety reminder shown on listing pages and in chats, in the visitor's language.
export async function ScamBanner() {
  const { t } = await getT();
  return (
    <div className="banner banner-warn" role="note">
      <Warning size={22} />
      <div>
        <b>{t("scam.title")}</b> {t("scam.body")}
      </div>
    </div>
  );
}
