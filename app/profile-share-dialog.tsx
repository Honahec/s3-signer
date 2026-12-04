"use client";

import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmActionDialog } from "@/app/confirm-action-dialog";
import { api, messageOf } from "@/app/dashboard-utils";
import { BusyIcon } from "@/app/generate-link-shared";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProfileShareAccount, PublicOssProfile } from "@/lib/types";

export function ProfileShareDialog({ profile, open, onClose, onClosed }: {
  profile: PublicOssProfile;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
}) {
  const labelId = useId();
  const closeId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [accounts, setAccounts] = useState<ProfileShareAccount[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [revokeAccount, setRevokeAccount] = useState<ProfileShareAccount | null>(null);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const path = `/api/oss-profiles/${profile.id}/shares`;

  useEffect(() => {
    const controller = new AbortController();
    api<{ accounts: ProfileShareAccount[] }>(path, { signal: controller.signal })
      .then(({ accounts }) => setAccounts(accounts))
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(messageOf(error));
      });
    return () => controller.abort();
  }, [attempt, path]);

  const eligible = accounts?.filter((account) => account.canShare && !account.shareId) ?? [];
  const recipients = accounts?.filter((account) => account.shareId) ?? [];
  const selectedAccount = eligible.find((account) => account.id === selectedId);
  const nameCounts = new Map<string, number>();
  for (const account of accounts ?? []) {
    nameCounts.set(account.name, (nameCounts.get(account.name) ?? 0) + 1);
  }
  const accountLabel = ({ name, id }: ProfileShareAccount) =>
    (nameCounts.get(name) ?? 0) > 1 ? `${name} · ${id}` : name;

  async function share(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount || sharing) return;
    setSharing(true);
    setShareError(null);
    try {
      const { shareId } = await api<{ shareId: string }>(path, {
        method: "POST",
        body: JSON.stringify({ recipientId: selectedAccount.id }),
      });
      setAccounts((current) => current?.map((account) =>
        account.id === selectedAccount.id ? { ...account, shareId } : account,
      ) ?? null);
      setSelectedId(null);
      toast.success("Profile shared.");
    } catch (error) {
      setShareError(messageOf(error));
    } finally {
      setSharing(false);
    }
  }

  async function revoke() {
    if (!revokeAccount?.shareId || revoking) return;
    setRevoking(true);
    setRevokeError(null);
    try {
      await api(`${path}/${revokeAccount.shareId}/revoke`, { method: "POST" });
      setAccounts((current) => current?.map((account) =>
        account.id === revokeAccount.id ? { ...account, shareId: null } : account,
      ) ?? null);
      setRevokeOpen(false);
      toast.success("Share revoked.");
    } catch (error) {
      setRevokeError(messageOf(error));
    } finally {
      setRevoking(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => !nextOpen && !sharing && !revokeOpen && onClose()}
      onOpenChangeComplete={(nextOpen) => !nextOpen && onClosed()}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-nested-dialog-open:opacity-0 sm:max-w-md"
        showCloseButton={false}
        initialFocus={title}
        finalFocus={() => document.getElementById(`profile-actions-${profile.id}`) ?? document.getElementById("add-profile")}
      >
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="wrap-anywhere outline-none">
            Share {profile.name}
          </DialogTitle>
          <DialogDescription>
            Recipients can browse objects and create download links using this profile.
          </DialogDescription>
        </DialogHeader>

        {loadError ? (
          <div className="flex items-center justify-between gap-2">
            <FieldError>Couldn’t load sharing settings. {loadError}</FieldError>
            <Button variant="outline" size="sm" onClick={() => {
              setLoadError(null);
              setAttempt((current) => current + 1);
            }}>Retry</Button>
          </div>
        ) : accounts ? (
          <>
            <form onSubmit={share}>
              <FieldGroup className="gap-2">
                <div className="flex items-end gap-2">
                  <Field className="min-w-0 flex-1" data-disabled={sharing || eligible.length === 0 || undefined}>
                    <FieldLabel id={labelId}>S3 Signer user</FieldLabel>
                    <Select value={selectedId} onValueChange={(id) => {
                      setSelectedId(id);
                      setShareError(null);
                    }} disabled={sharing || eligible.length === 0}>
                      <SelectTrigger className="w-full" aria-labelledby={labelId}>
                        <SelectValue className="min-w-0">
                          <span className="truncate">
                            {selectedAccount
                              ? accountLabel(selectedAccount)
                              : eligible.length ? "Choose a user" : "No eligible users"}
                          </span>
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {eligible.map((account) => (
                            <SelectItem key={account.id} value={account.id} label={accountLabel(account)}>
                              <span className="whitespace-normal wrap-anywhere">{accountLabel(account)}</span>
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Button type="submit" disabled={!selectedAccount || sharing}>
                    <BusyIcon busy={sharing} idle={<UserPlusIcon data-icon="inline-start" />} />
                    Share
                  </Button>
                </div>
                {shareError && <FieldError>{shareError}</FieldError>}
              </FieldGroup>
            </form>

            <section className="flex flex-col gap-2" aria-label="Shared with">
              <h3 className="font-medium">Shared with</h3>
              {recipients.length ? (
                <ul className="flex max-h-40 flex-col gap-2 overflow-y-auto">
                  {recipients.map((account) => (
                    <li key={account.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 wrap-anywhere">{accountLabel(account)}</span>
                      <Button
                        id={`revoke-share-${account.shareId}`}
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={sharing}
                        aria-label={`Revoke access for ${accountLabel(account)}`}
                        onClick={() => {
                          setRevokeAccount(account);
                          setRevokeError(null);
                          setRevokeOpen(true);
                        }}
                      >
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted-foreground">No one yet.</p>}
            </section>
          </>
        ) : <p role="status" className="text-muted-foreground">Loading sharing settings…</p>}

        <DialogFooter>
          <DialogClose render={<Button id={closeId} variant="outline" disabled={sharing} />}>Close</DialogClose>
        </DialogFooter>

        {revokeAccount && (
          <ConfirmActionDialog
            open={revokeOpen}
            busy={revoking}
            error={revokeError}
            onClose={() => setRevokeOpen(false)}
            onClosed={() => setRevokeAccount(null)}
            confirmation={{
              title: `Revoke access for ${accountLabel(revokeAccount)}?`,
              description: "This user will lose access to the profile. Download links they created through this share will stop working.",
              action: "Revoke access",
              triggerId: `revoke-share-${revokeAccount.shareId}`,
              fallbackId: closeId,
              submit: revoke,
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
