"use client";

import { type FormEvent, useEffect, useId, useState } from "react";
import { CopyIcon, Link2Icon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmActionDialog } from "@/app/confirm-action-dialog";
import { api, formatDate, messageOf } from "@/app/dashboard-utils";
import { BusyIcon } from "@/app/generate-link-shared";
import { InvitationStatusBadge } from "@/app/invitation-status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { OutgoingProfileRequest, ProfileInvitation } from "@/lib/invitation-types";
import type { PublicOssProfile } from "@/lib/types";

type Settings = { invitations: ProfileInvitation[]; requests: OutgoingProfileRequest[] };
type RevokeAction = { id: string; action: "revoke-invitation" } | { id: string; action: "revoke"; name: string };

const timeUnits = [
  { value: "60", label: "Minutes" },
  { value: "3600", label: "Hours" },
  { value: "86400", label: "Days" },
];

export function ProfileInvitationsDialog({ profile, open, onClose, onClosed }: {
  profile: PublicOssProfile;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
}) {
  const durationId = useId();
  const maxUsesId = useId();
  const urlId = useId();
  const refreshId = useId();
  const path = `/api/oss-profiles/${profile.id}/invitations`;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState("24");
  const [unit, setUnit] = useState("3600");
  const [maxUses, setMaxUses] = useState("1");
  const [newInvitation, setNewInvitation] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<RevokeAction | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<Settings>(path, { signal: controller.signal }).then(setSettings).catch((error) => {
      if (!controller.signal.aborted) setError(messageOf(error));
    });
    return () => controller.abort();
  }, [path]);

  async function run(action: string, update?: () => Promise<void>) {
    if (busy) return;
    setBusy(action);
    setError(null);
    try {
      await update?.();
      setSettings(await api<Settings>(path));
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(null);
    }
  }

  async function createInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run("create", async () => {
      const created = await api<{ invitation: ProfileInvitation; url: string }>(path, {
        method: "POST",
        body: JSON.stringify({ action: "create", expiresInSeconds: Number(duration) * Number(unit), maxUses: Number(maxUses) }),
      });
      setNewInvitation({ id: created.invitation.id, url: created.url });
      toast.success("Invitation created.");
    });
  }

  async function decide(request: OutgoingProfileRequest, action: "approve" | "decline") {
    await run(action, async () => {
      await api(path, { method: "POST", body: JSON.stringify({ action, claimId: request.id }) });
      toast.success(action === "approve" ? "Access approved." : "Request declined.");
    });
  }

  async function confirmRevocation() {
    if (!revoke || busy) return;
    setConfirmError(null);
    setBusy("revoke");
    try {
      const payload = revoke.action === "revoke-invitation"
        ? { action: revoke.action, inviteId: revoke.id }
        : { action: revoke.action, claimId: revoke.id };
      await api(path, { method: "POST", body: JSON.stringify(payload) });
    } catch (error) {
      setConfirmError(messageOf(error));
      setBusy(null);
      return;
    }
    if (revoke.action === "revoke-invitation" && newInvitation?.id === revoke.id) setNewInvitation(null);
    setConfirmOpen(false);
    toast.success(revoke.action === "revoke-invitation" ? "Invitation revoked." : "Access revoked.");
    try {
      setSettings(await api<Settings>(path));
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(null);
    }
  }

  function openRevocation(action: RevokeAction) {
    setRevoke(action);
    setConfirmError(null);
    setConfirmOpen(true);
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && !busy && !confirmOpen && onClose()}
      onOpenChangeComplete={(value) => !value && onClosed()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-nested-dialog-open:opacity-0 sm:max-w-xl"
        showCloseButton={false} finalFocus={() => document.getElementById(`profile-actions-${profile.id}`)}>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">Invitation links for {profile.name}</DialogTitle>
          <DialogDescription>Invite signed-in users to browse objects and create download links.</DialogDescription>
        </DialogHeader>

        {!settings && !error && <p className="text-muted-foreground" role="status">Loading invitations…</p>}
        {error && <FieldError>{error}</FieldError>}
        <Tabs defaultValue="links">
          <TabsList>
            <TabsTrigger value="links">Links</TabsTrigger>
            <TabsTrigger value="requests">Cross-instance requests</TabsTrigger>
          </TabsList>
          <TabsContent value="links" className="flex flex-col gap-4">
            <form onSubmit={createInvitation}>
              <FieldGroup className="gap-3">
                <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <Field>
                    <FieldLabel htmlFor={durationId}>Valid for</FieldLabel>
                    <div className="flex gap-2">
                      <Input id={durationId} className="min-w-0" type="number" min={1}
                        max={365 * 86400 / Number(unit)} required value={duration} onChange={(e) => setDuration(e.target.value)} />
                      <Select items={timeUnits} value={unit} onValueChange={(value) => value && setUnit(value)}>
                        <SelectTrigger aria-label="Time unit"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectGroup>
                          {timeUnits.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                        </SelectGroup></SelectContent>
                      </Select>
                    </div>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={maxUsesId}>Max acceptances</FieldLabel>
                    <Input id={maxUsesId} type="number" min={1} max={1000000} required value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
                  </Field>
                </div>
                <Button type="submit" className="self-start" disabled={!!busy}>
                  <BusyIcon busy={busy === "create"} idle={<Link2Icon data-icon="inline-start" />} />
                  Create invitation link
                </Button>
              </FieldGroup>
            </form>

            {newInvitation && (
              <Field>
                <FieldLabel htmlFor={urlId}>Copy this invitation link before closing</FieldLabel>
                <div className="flex gap-2">
                  <Input id={urlId} className="min-w-0" readOnly value={newInvitation.url} onFocus={(event) => event.target.select()} />
                  <Button variant="outline" type="button" onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(newInvitation.url);
                      toast.success("Invitation link copied.");
                    } catch (error) {
                      setError(messageOf(error));
                    }
                  }}><CopyIcon data-icon="inline-start" /> Copy</Button>
                </div>
              </Field>
            )}

            {settings && (settings.invitations.length ? (
              <ul className="flex flex-col divide-y" aria-label="Invitation links">
                {settings.invitations.map((invite) => (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium">{invite.uses} of {invite.maxUses} accepted</span>
                      <span className="text-xs text-muted-foreground">Expires {formatDate(invite.expiresAt)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <InvitationStatusBadge status={invite.status} />
                      {invite.status === "open" && (
                        <Button id={`revoke-${invite.id}`} variant="outline" size="sm" disabled={!!busy}
                          onClick={() => openRevocation({ id: invite.id, action: "revoke-invitation" })}>Revoke link</Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted-foreground">No invitation links yet.</p>)}
          </TabsContent>
          <TabsContent value="requests" className="flex flex-col gap-3">
            {settings && (settings.requests.length ? (
              <ul className="flex flex-col divide-y" aria-label="Cross-instance requests">
                {settings.requests.map((request) => (
                  <li key={request.id} className="flex flex-col justify-between gap-2 py-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 wrap-anywhere">
                      <p className="font-medium">{request.recipientName}</p>
                      <p className="text-xs text-muted-foreground">{request.recipientOrigin}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2" aria-label={`Actions for ${request.recipientName}`}>
                      <InvitationStatusBadge status={request.status} />
                      {request.status === "pending" && (
                        <>
                          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => decide(request, "decline")}>Decline</Button>
                          <Button size="sm" disabled={!!busy} onClick={() => decide(request, "approve")}>Approve</Button>
                        </>
                      )}
                      {request.status === "accepted" && (
                        <Button id={`revoke-${request.id}`} variant="outline" size="sm" disabled={!!busy}
                          onClick={() => openRevocation({ id: request.id, action: "revoke", name: request.recipientName })}>Revoke access</Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted-foreground">No cross-instance requests yet.</p>)}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button id={refreshId} type="button" variant="outline" onClick={() => run("refresh")} disabled={!!busy}>
            <BusyIcon busy={busy === "refresh"} idle={<RefreshCwIcon data-icon="inline-start" />} /> Refresh
          </Button>
          <DialogClose render={<Button type="button" disabled={!!busy} />}>Close</DialogClose>
        </DialogFooter>

        {revoke && (
          <ConfirmActionDialog open={confirmOpen} busy={busy === "revoke"} error={confirmError}
            onClose={() => setConfirmOpen(false)} onClosed={() => setRevoke(null)}
            confirmation={{
              title: revoke.action === "revoke-invitation" ? "Revoke this invitation link?" : `Revoke access for ${revoke.name}?`,
              description: revoke.action === "revoke-invitation"
                ? "This link will stop accepting new users and pending requests. Existing grants can be revoked separately."
                : "This user will lose access to the profile. Download links they created through this grant will stop working.",
              action: revoke.action === "revoke-invitation" ? "Revoke link" : "Revoke access",
              triggerId: `revoke-${revoke.id}`, fallbackId: refreshId, submit: confirmRevocation,
            }} />
        )}
      </DialogContent>
    </Dialog>
  );
}
