import { type FormEvent, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyIcon, KeyRoundIcon, Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  apiKeyProfileLabel,
  apiKeyStatus,
  formatDate,
  messageOf,
} from "@/app/dashboard-utils";
import { ValidityField } from "@/app/generate-link-shared";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PublicApiKey, PublicOssProfile } from "@/lib/types";
import { DEFAULT_API_KEY_EXPIRATION_SECONDS } from "@/lib/api-key-policy";

interface ApiKeysPanelProps {
  readonly profiles: readonly PublicOssProfile[];
  readonly ownerId: string;
}

export function ApiKeysPanel({ profiles, ownerId }: ApiKeysPanelProps) {
  const client = useQueryClient();
  const queryKey = ["api-keys", ownerId];
  const { data: keys = [], isPending: loading, error, refetch } = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      (await api<{ keys: PublicApiKey[] }>("/api/api-keys", { signal })).keys,
    retry: 1,
  });
  const cancel = useRef<HTMLButtonElement>(null);
  const revokeTrigger = useRef<HTMLButtonElement | null>(null);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [profileId, setProfileId] = useState("");
  const [validForSeconds, setValidForSeconds] = useState(String(DEFAULT_API_KEY_EXPIRATION_SECONDS));
  const [creating, setCreating] = useState(false);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [revokeKey, setRevokeKey] = useState<PublicApiKey | null>(null);
  const [revoking, setRevoking] = useState(false);

  const selectedProfile = profiles.find((profile) => profile.id === profileId);

  function openCreate() {
    setProfileId(profiles.find((profile) => profile.isDefault)?.id ?? profiles[0]?.id ?? "");
    setCreateOpen(true);
  }

  async function createKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating || !selectedProfile) return;
    setCreating(true);
    try {
      const data = await api<{ key: PublicApiKey; token: string }>(
        "/api/api-keys",
        {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            profileId: selectedProfile.id,
            expiresInSeconds: Number(validForSeconds),
          }),
        },
      );
      void client.invalidateQueries({ queryKey });
      setIssuedToken(data.token);
      setName("");
      setValidForSeconds(String(DEFAULT_API_KEY_EXPIRATION_SECONDS));
      setCreateOpen(false);
    } catch (caught) {
      toast.error(messageOf(caught));
    } finally {
      setCreating(false);
    }
  }

  async function revoke() {
    if (!revokeKey || revoking) return;
    setRevoking(true);
    try {
      await api(`/api/api-keys/${revokeKey.id}/revoke`, { method: "POST" });
      void client.invalidateQueries({ queryKey });
      setRevokeKey(null);
      toast.success("API key revoked.");
    } catch (caught) {
      toast.error(messageOf(caught));
    } finally {
      setRevoking(false);
    }
  }

  async function copyToken() {
    if (!issuedToken) return;
    try {
      await navigator.clipboard.writeText(issuedToken);
      toast.success("Token copied.");
    } catch (caught) {
      toast.error(messageOf(caught));
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>API Keys</CardTitle>
          <CardDescription>
            Bearer tokens for programmatic access to the v1 API.
          </CardDescription>
          <CardAction>
            <Button type="button" onClick={openCreate} ref={createTrigger} disabled={loading}>
              <PlusIcon data-icon="inline-start" />
              Create key
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {error && (
            <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <span>{messageOf(error)}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} disabled={loading}>
                Retry
              </Button>
            </div>
          )}
          {loading && keys.length === 0 ? (
            <div role="status" className="space-y-2">
              <span className="sr-only">Loading API keys…</span>
              <Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" />
            </div>
          ) : keys.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Prefix</TableHead>
                  <TableHead>Profile</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead>Last used</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {keys.map((key) => (
                  <TableRow key={key.id}>
                    <TableCell className="font-medium">{key.name}</TableCell>
                    <TableCell className="font-mono text-xs">{key.keyPrefix}</TableCell>
                    <TableCell>{apiKeyProfileLabel(key, profiles)}</TableCell>
                    <TableCell>{formatDate(key.expiresAt, "Never")}</TableCell>
                    <TableCell>{formatDate(key.lastUsedAt, "Never")}</TableCell>
                    <TableCell>
                      <ApiKeyStatus keyItem={key} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button type="button" variant="destructive" size="icon-xs" onClick={(event) => { revokeTrigger.current = event.currentTarget; setRevokeKey(key); }} aria-label={`Revoke ${key.name}`}>
                        <Trash2Icon />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : error ? null : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><KeyRoundIcon /></EmptyMedia>
                <EmptyTitle>No API keys</EmptyTitle>
                <EmptyDescription>Create a key to access the v1 API.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={(open) => !creating && setCreateOpen(open)}>
        <DialogContent>
          <form onSubmit={createKey}>
            <DialogHeader>
              <DialogTitle>Create API key</DialogTitle>
              <DialogDescription>The token is shown only once after creation.</DialogDescription>
            </DialogHeader>
            <FieldGroup className="py-4">
              <Field>
                <FieldLabel htmlFor="api-key-name">Name</FieldLabel>
                <Input id="api-key-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} autoComplete="off" />
              </Field>
              <Field data-invalid={!selectedProfile || undefined}>
                <FieldLabel id="api-key-profile">Profile</FieldLabel>
                <Select value={profileId} disabled={profiles.length === 0} onValueChange={(value) => value !== null && setProfileId(value)}>
                  <SelectTrigger className="w-full" aria-labelledby="api-key-profile" aria-describedby="api-key-profile-help" aria-invalid={!selectedProfile}>
                    <SelectValue>
                      {selectedProfile?.name ?? "Select a profile"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {profiles.map((profile) => (
                        <SelectItem key={profile.id} value={profile.id}>{profile.name} · {profile.bucket}</SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription id="api-key-profile-help">
                  {profiles.length === 0
                    ? "Add an OSS profile to create an API key."
                    : !selectedProfile
                      ? "Choose an enabled profile to continue."
                      : "This key can access only the selected profile."}
                </FieldDescription>
              </Field>
              <ValidityField value={validForSeconds} onValueChange={setValidForSeconds} allowPermanent={false} />
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>Cancel</Button>
              <Button type="submit" disabled={creating || !selectedProfile || !name.trim()}>
                {creating && <Loader2Icon className="animate-spin" data-icon="inline-start" />} Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={issuedToken !== null} onOpenChange={(open) => !open && setIssuedToken(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save your API token</DialogTitle>
            <DialogDescription>This token will not be shown again. Store it somewhere secure before closing.</DialogDescription>
          </DialogHeader>
          <div className="my-2 flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
            <code className="min-w-0 flex-1 break-all text-xs select-all">{issuedToken}</code>
            <Button type="button" variant="outline" size="icon-sm" onClick={copyToken} aria-label="Copy token"><CopyIcon /></Button>
          </div>
          <DialogFooter><Button type="button" onClick={() => setIssuedToken(null)}>I saved it</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={revokeKey !== null} onOpenChange={(open) => !open && !revoking && setRevokeKey(null)}>
        <AlertDialogContent initialFocus={cancel} finalFocus={() => revokeTrigger.current?.isConnected ? revokeTrigger.current : createTrigger.current}>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {revokeKey?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This immediately disables the token and cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancel} disabled={revoking}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={revoke} disabled={revoking}>
              {revoking && <Loader2Icon className="animate-spin" data-icon="inline-start" />} Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ApiKeyStatus({ keyItem }: { keyItem: PublicApiKey }) {
  const status = apiKeyStatus(keyItem);
  if (status === "profile-disabled") {
    return <Badge variant="destructive">Profile disabled</Badge>;
  }
  if (status === "expired") {
    return <Badge variant="secondary">Expired</Badge>;
  }
  return <Badge>Active</Badge>;
}
