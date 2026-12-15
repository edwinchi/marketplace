import { redirect } from "next/navigation";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getAccountProfile } from "@/lib/account-profile";
import { AccountSidebar } from "@/components/account-sidebar";
import { ProfileCard } from "@/components/account/profile-card";

// Profile card + grouped sidebar (Selling / Account / Buying) — only lists sections this app
// actually has something behind.
export default async function MyAccountLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login");
  const p = await getAccountProfile({ id: profile.id });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 md:flex-row lg:px-8">
      <aside className="w-full shrink-0 md:w-60">
        <AccountSidebar card={p ? <ProfileCard p={p} /> : null} />
      </aside>
      {/* div, not main: the root layout already wraps every page in the one <main id="main-content">. */}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
