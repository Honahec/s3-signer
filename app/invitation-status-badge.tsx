import { Badge } from "@/components/ui/badge";
import type { ClaimStatus, InvitationStatus } from "@/lib/invitation-types";

const labels: Record<ClaimStatus | InvitationStatus, string> = {
  open: "Open",
  pending: "Awaiting approval",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
  exhausted: "Limit reached",
  revoked: "Revoked",
  unavailable: "Unavailable",
};

export function InvitationStatusBadge({ status }: { status: ClaimStatus | InvitationStatus }) {
  const variant = status === "open" || status === "accepted" ? "default" : "secondary";
  return <Badge variant={variant}>{labels[status]}</Badge>;
}
