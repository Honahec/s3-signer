import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth";
import { InviteLanding } from "./invite-landing";

export default async function ProfileInvitePage() {
  const session = await getServerSession(getAuthOptions());
  return <InviteLanding signedIn={Boolean(session?.user?.id)} />;
}
