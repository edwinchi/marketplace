import type { SocialNetwork } from "@/components/social-icon";

// MarketitNow's own social media profiles, shown as round icons in the footer. Fill in the real
// profile address for each account that exists; an empty href is left out, and the whole row stays
// hidden while none are set (never link to a guessed or someone else's profile).
export const SOCIAL_LINKS: { network: SocialNetwork; label: string; href: string }[] = [
  { network: "facebook", label: "Facebook", href: "" },
  { network: "instagram", label: "Instagram", href: "" },
  { network: "tiktok", label: "TikTok", href: "" },
  { network: "youtube", label: "YouTube", href: "" },
  { network: "x", label: "X", href: "" },
  { network: "linkedin", label: "LinkedIn", href: "" },
  { network: "whatsapp", label: "WhatsApp", href: "" },
].filter((l): l is { network: SocialNetwork; label: string; href: string } => !!l.href);
