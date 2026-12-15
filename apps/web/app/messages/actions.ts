"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { checkRateLimit } from "@/lib/rate-limit";
import { checkImage } from "@/lib/upload-safety";

// Caps against spam and storage abuse (the database also limits message length, 20260101010800).
const MAX_MESSAGE_CHARS = 5000;
const MAX_ADDRESS_CHARS = 500;
const MESSAGES_PER_10_MIN = 120;
const PHOTOS_PER_10_MIN = 20;

// Finds-or-creates the conversation for this buyer+listing via the start_conversation() DB
// function (agents.md §12) — that function derives the seller from the listing itself and is the
// only path allowed to insert conversation/participant rows, so this action can't be tricked into
// creating a conversation with an arbitrary "seller".
export async function startConversation(listingId: string): Promise<{ conversationId: string | null; error: string | null }> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { conversationId: null, error: "Sign in to message a seller." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_conversation", { p_listing_id: listingId });
  if (error) return { conversationId: null, error: error.message };
  return { conversationId: data as string, error: null };
}

export async function sendMessage(conversationId: string, content: string): Promise<{ error: string | null }> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { error: "Sign in to send messages." };
  const trimmed = content.trim();
  if (!trimmed) return { error: null };
  if (trimmed.length > MAX_MESSAGE_CHARS) return { error: `Messages can be up to ${MAX_MESSAGE_CHARS} characters.` };
  if (!(await checkRateLimit(`send-message:${profile.id}`, MESSAGES_PER_10_MIN, 600))) return { error: "You're sending messages very quickly — wait a few minutes." };

  const supabase = await createClient();
  const { error } = await supabase.from("messages").insert({ conversation_id: conversationId, sender_id: profile.id, content: trimmed });
  if (error) return { error: error.message };

  // Sending a message obviously means you've seen everything up to now — keeps your own unread
  // count from immediately reflecting the message you just sent.
  await supabase.from("conversation_participants").update({ last_read_at: new Date().toISOString() }).eq("conversation_id", conversationId).eq("profile_id", profile.id);

  revalidatePath("/messages");
  return { error: null };
}

// Server Actions can receive File objects straight out of a submitted FormData, same pattern as
// listing photo upload (app/listings/actions.ts's uploadPhotos) -- no separate signed-upload-URL
// dance needed. Path is <conversation_id>/<...> so message_media_participant_insert (storage RLS,
// 20260101004800) can check the uploader is actually a participant in that exact conversation.
export async function sendMessagePhoto(conversationId: string, formData: FormData): Promise<{ error: string | null }> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { error: "Sign in to share a photo." };

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "No photo selected." };
  const checked = await checkImage(file);
  if (!checked) return { error: "Send a JPG, PNG, WEBP, GIF or HEIC photo up to 15 MB." };
  if (!(await checkRateLimit(`send-photo:${profile.id}`, PHOTOS_PER_10_MIN, 600))) return { error: "You're sending photos very quickly — wait a few minutes." };

  const supabase = await createClient();
  const path = `${conversationId}/${Date.now()}-${profile.id}.${checked.ext}`;
  const { error: uploadError } = await supabase.storage.from("message-media").upload(path, file, { upsert: false, contentType: checked.type });
  if (uploadError) return { error: uploadError.message };

  const { error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: profile.id, attachment_key: path, message_type: "image", content: null });
  if (error) return { error: error.message };

  await supabase.from("conversation_participants").update({ last_read_at: new Date().toISOString() }).eq("conversation_id", conversationId).eq("profile_id", profile.id);
  revalidatePath("/messages");
  return { error: null };
}

// Free-text, sender-confirmed -- this project collects no full street-address field anywhere (only
// city/postal code on a profile, and a separate per-listing location), so there's nothing honest to
// auto-fill and silently send. The composer pre-fills the city as a starting point; the sender
// still has to review and hit send.
export async function sendMessageAddress(conversationId: string, addressText: string): Promise<{ error: string | null }> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { error: "Sign in to share an address." };
  const trimmed = addressText.trim();
  if (!trimmed) return { error: "Enter an address to share." };
  if (trimmed.length > MAX_ADDRESS_CHARS) return { error: "That address is too long." };
  if (!(await checkRateLimit(`send-message:${profile.id}`, MESSAGES_PER_10_MIN, 600))) return { error: "You're sending messages very quickly — wait a few minutes." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: profile.id, content: trimmed, message_type: "address" });
  if (error) return { error: error.message };

  await supabase.from("conversation_participants").update({ last_read_at: new Date().toISOString() }).eq("conversation_id", conversationId).eq("profile_id", profile.id);
  revalidatePath("/messages");
  return { error: null };
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return;
  const supabase = await createClient();
  await supabase
    .from("conversation_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("profile_id", profile.id);
  revalidatePath("/messages");
}
