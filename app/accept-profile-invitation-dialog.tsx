"use client";

import { type FormEvent, useId, useState } from "react";
import { RefreshCwIcon } from "lucide-react";
import { api, messageOf } from "@/app/dashboard-utils";
import { BusyIcon } from "@/app/generate-link-shared";
import { InvitationStatusBadge } from "@/app/invitation-status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ClaimStatus, IncomingProfileInvitation } from "@/lib/invitation-types";

export function AcceptProfileInvitationDialog({ open, imports, refresh, onClose, onClosed }: {
  open: boolean;
  imports: readonly IncomingProfileInvitation[];
  refresh: () => Promise<void>;
  onClose: () => void;
  onClosed: () => void;
}) {
  const inputId = useId();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"submit" | "refresh" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ClaimStatus | null>(null);

  async function update(action: "submit" | "refresh") {
    if (busy) return;
    setBusy(action);
    setError(null);
    try {
      if (action === "submit") {
        const data = await api<{ status: ClaimStatus; remote?: true }>("/api/profile-invites", { method: "POST", body: JSON.stringify({ url }) });
        setStatus(data.remote ? null : data.status);
        setUrl("");
      } else {
        setStatus(null);
      }
      await refresh();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update("submit");
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && !busy && onClose()}
      onOpenChangeComplete={(value) => !value && onClosed()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={false}
        finalFocus={() => document.getElementById("accept-profile-invitation")}>
        <DialogHeader>
          <DialogTitle>Accept a profile invitation</DialogTitle>
          <DialogDescription>Paste a link to use the profile on this instance. For links from another instance, the owner approves access first.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup className="gap-2">
            <Field>
              <FieldLabel htmlFor={inputId}>Invitation link</FieldLabel>
              <Input id={inputId} type="url" required maxLength={2048} value={url} placeholder="https://signer.example/profile-invite#…"
                onChange={(event) => { setUrl(event.target.value); setStatus(null); }} disabled={busy === "submit"} />
            </Field>
            <Button type="submit" className="self-start" disabled={!!busy || !url.trim()}>
              {busy === "submit" ? "Submitting…" : "Accept invitation"}
            </Button>
            {error && <FieldError>{error}</FieldError>}
            {status && <div role="status"><InvitationStatusBadge status={status} /></div>}
          </FieldGroup>
        </form>

        {imports.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="font-medium">Invitations from other instances</h3>
            <ul className="flex flex-col divide-y">
              {imports.map((item) => (
                <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={item.id}>
                  <div className="min-w-0 wrap-anywhere">
                    <p className="font-medium">{item.profileName}</p>
                    <p className="text-xs text-muted-foreground">{item.sourceOrigin}</p>
                  </div>
                  <InvitationStatusBadge status={item.status} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <DialogFooter>
          <Button variant="outline" type="button" onClick={() => update("refresh")} disabled={!!busy}>
            <BusyIcon busy={busy === "refresh"} idle={<RefreshCwIcon data-icon="inline-start" />} /> Refresh status
          </Button>
          <DialogClose render={<Button type="button" disabled={!!busy} />}>Close</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
