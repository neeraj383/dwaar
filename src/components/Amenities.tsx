import { AMENITIES, TENANT_PREFS } from "@/lib/listing";
import type { MessageKey, T } from "@/lib/i18n";
import { Balcony, Bike, Bolt, Briefcase, Car, Cctv, Drop, Dumbbell, Family, Flame, Gate, Guard, Lift, User, Waves, Well } from "./Icons";

// A home's amenities and who the owner prefers, as a two-column icon list (like Airbnb), in the visitor's language.
const AMENITY_ICON: Record<keyof typeof AMENITIES, (p: { size?: number }) => React.ReactNode> = {
  parking_car: Car, parking_bike: Bike, lift: Lift, power_backup: Bolt, water_24x7: Drop, borewell: Well,
  cauvery_water: Drop, security: Guard, cctv: Cctv, gym: Dumbbell, pool: Waves, gated: Gate, piped_gas: Flame, balcony: Balcony,
};
const PREF_ICON: Record<keyof typeof TENANT_PREFS, (p: { size?: number }) => React.ReactNode> = {
  family: Family, bachelor_men: User, bachelor_women: User, company: Briefcase,
};

export function AmenityList({ items, t }: { items: string[]; t: T }) {
  return (
    <ul className="amen-list">
      {items.filter((a): a is keyof typeof AMENITIES => a in AMENITIES).map((a) => {
        const Icon = AMENITY_ICON[a];
        return <li key={a}><Icon size={22} /> {t(`amen.${a}` as MessageKey)}</li>;
      })}
    </ul>
  );
}

export function PrefList({ items, t }: { items: string[]; t: T }) {
  return (
    <ul className="amen-list">
      {items.filter((p): p is keyof typeof TENANT_PREFS => p in TENANT_PREFS).map((p) => {
        const Icon = PREF_ICON[p];
        return <li key={p}><Icon size={22} /> {t(`pref.${p}` as MessageKey)}</li>;
      })}
    </ul>
  );
}
