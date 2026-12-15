// Green outlined action button (Make an offer, Request call back, Sell one like this). Its own
// classes rather than buttonVariants + colour overrides: the site's "outline" variant is filled
// green with white text, and overriding its colours without class merging let the browser pick
// white-on-white / green-on-green, which made these buttons' text invisible.
export const OUTLINE_GREEN = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#008200] bg-background px-4 text-sm font-medium text-[#008200] transition-colors hover:bg-[#008200]/5";
