// Quick-sell shortcuts: on step 1 of posting an ad (beside "Sell your car") and on the homepage.
// Category stable key, icon in /icons/cat, PostAd.* label. The homepage links to
// /listings/new?quick=<key>, which opens step 1 with that category already chosen.
export const QUICK_SELL = [
  { key: "books-grp-school-studie-en-wetenschap", icon: "books", label: "quickTextbooks" },
  { key: "telecom-grp-mobiele-telefoons", icon: "mobile_phone", label: "quickPhone" },
  { key: "computers-software-laptops", icon: "laptop", label: "quickLaptop" },
  { key: "home-interior", icon: "couch_and_lamp", label: "quickFurniture" },
  { key: "womens-clothing", icon: "dress", label: "quickFashion" },
  { key: "houses-rooms", icon: "house_with_garden", label: "quickProperty" },
  { key: "services-trades", icon: "hammer_and_wrench", label: "quickService" },
  { key: "food-agriculture", icon: "sheaf_of_rice", label: "quickFood" },
  { key: "tickets", icon: "admission_tickets", label: "quickTickets" },
  { key: "jobs", icon: "briefcase", label: "quickJob" },
  { key: "seeking-work", icon: "page_facing_up", label: "quickCv" },
] as const;

// Every key the ?quick= parameter accepts: the shortcuts plus "cars" for "Sell your car".
export function isQuickSellKey(key: string): boolean {
  return key === "cars" || QUICK_SELL.some((q) => q.key === key);
}
