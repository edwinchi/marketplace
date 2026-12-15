// MarketitNow's own social media profiles, shown under "Follow us" in the footer. Fill in the
// real profile address for each account that exists; an empty href is left out, and the whole
// block stays hidden while none are set (never link to a guessed or someone else's profile).
export const SOCIAL_LINKS: { label: string; href: string }[] = [
  { label: "Facebook", href: "" },
  { label: "Instagram", href: "" },
  { label: "TikTok", href: "" },
  { label: "YouTube", href: "" },
  { label: "X (Twitter)", href: "" },
].filter((l) => l.href);
