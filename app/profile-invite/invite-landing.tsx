"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { CopyIcon } from "lucide-react";
import { api, formatDate, messageOf } from "@/app/dashboard-utils";
import { InvitationStatusBadge } from "@/app/invitation-status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { invitationPath, invitationTokenPattern, type InvitationPreview } from "@/lib/invitation-types";

function subscribeToFragment(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function invitationUrl(token: string) {
  return `${window.location.origin}${invitationPath}#${token}`;
}

export function InviteLanding({ signedIn }: { signedIn: boolean }) {
  const token = useSyncExternalStore(subscribeToFragment, () => window.location.hash.slice(1), () => "");
  return <InvitationCard key={token} signedIn={signedIn} token={token} />;
}

function InvitationCard({ signedIn, token }: { signedIn: boolean; token: string }) {
  const validToken = invitationTokenPattern.test(token);
  const [preview, setPreview] = useState<InvitationPreview>();
  const [error, setError] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!signedIn || !validToken) return;
    const controller = new AbortController();
    api<InvitationPreview>("/api/profile-invites", { signal: controller.signal, headers: { authorization: `Invite ${token}` } })
      .then(setPreview)
      .catch((error) => { if (!controller.signal.aborted) setError(messageOf(error)); });
    return () => controller.abort();
  }, [signedIn, token, validToken]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/profile-invites", { method: "POST", body: JSON.stringify({ url: invitationUrl(token) }) });
      setPreview((current) => current && { ...current, status: "accepted" });
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(invitationUrl(token));
      setCopyMessage("Invitation link copied.");
    } catch (error) {
      setError(messageOf(error));
    }
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-4 sm:p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="wrap-anywhere">{preview?.profileName ?? "Profile invitation"}</CardTitle>
          <CardDescription className="wrap-anywhere">
            {preview ? `Shared by ${preview.sharedBy}` : "S3 Signer"}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {signedIn && validToken && !preview && !error && <p role="status" className="text-sm text-muted-foreground">Checking invitation…</p>}
          {!validToken && <p className="text-sm text-muted-foreground">Open the full invitation link you received.</p>}
          {preview && (
            <div className="flex flex-wrap items-center gap-2" role="status">
              <InvitationStatusBadge status={preview.status} />
              {preview.status === "open" && <span className="text-sm text-muted-foreground">Expires {formatDate(preview.expiresAt)}</span>}
            </div>
          )}
          {validToken && preview?.status !== "accepted" && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              To use this profile on another instance, copy the link and paste it under <strong>OSS Profiles → Accept invitation</strong> there.
            </p>
          )}
          {copyMessage && <p role="status" className="text-sm text-muted-foreground">{copyMessage}</p>}
          {error && <FieldError>{error}</FieldError>}
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          {validToken && !signedIn && (
            <Button onClick={() => void signIn("pocketid", { callbackUrl: invitationUrl(token) })}>Sign in to accept here</Button>
          )}
          {preview?.status === "open" && (
            <Button type="button" onClick={accept} disabled={busy}>{busy ? "Accepting…" : "Accept here"}</Button>
          )}
          {preview?.status === "accepted" ? (
            <Link className={buttonVariants()} href="/?tab=profiles">Open OSS Profiles</Link>
          ) : validToken && (
            <Button type="button" variant="outline" onClick={copy}><CopyIcon data-icon="inline-start" />Copy invitation</Button>
          )}
        </CardFooter>
      </Card>
    </main>
  );
}
