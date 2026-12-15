import { redirect } from "next/navigation";

// Editing moved to Settings (/settings): personal details, phone, company, stores, delivery,
// language, chats, feedback, password and account deletion each have their own page there.
export default function EditProfilePage() {
  redirect("/settings");
}
