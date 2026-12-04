"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmActionDialog, type Confirmation } from "@/app/confirm-action-dialog";
import { signOut } from "next-auth/react";
import { toast } from "sonner";
import { LogOutIcon, MoonIcon, RefreshCwIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { GenerateLinkPanel, type ArchiveCreatePayload } from "@/app/generate-link-panel";
import { ObjectBrowserDialog } from "@/app/object-browser-dialog";
import { ApiKeysPanel } from "@/app/api-keys-panel";
import { api, messageOf } from "@/app/dashboard-utils";
import type { DashboardOssProfile, LinkResponse, ObjectInfo, PublicOssProfile } from "@/lib/types";
import type { IncomingProfileInvitation } from "@/lib/invitation-types";
import { BusyIcon } from "@/app/generate-link-shared";
import { ProfilesPanel } from "@/app/profiles-panel";
import { ProfileDialog } from "@/app/profile-dialog";
import { HistoryPanel } from "@/app/history-panel";

interface DashboardClientProps {
  initialTab: "create" | "profiles";
  user: {
    id: string;
    name: string;
    email: string | null;
  };
}

export function DashboardClient({ user, initialTab }: DashboardClientProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [profiles, setProfiles] = useState<DashboardOssProfile[]>([]);
  const ownedProfiles = profiles.filter((profile): profile is PublicOssProfile => !("sharedBy" in profile));
  const [links, setLinks] = useState<LinkResponse[]>([]);
  const [imports, setImports] = useState<IncomingProfileInvitation[]>([]);
  const [unavailableSources, setUnavailableSources] = useState<string[]>([]);
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [objectKey, setObjectKey] = useState("");
  const [validForSeconds, setValidForSeconds] = useState("86400");
  const [maxDownloads, setMaxDownloads] = useState("");
  const [downloadFilename, setDownloadFilename] = useState("");
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [objectDialogOpen, setObjectDialogOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<PublicOssProfile | null>(
    null,
  );
  const [objectResults, setObjectResults] = useState<{
    profileId: string;
    objects: ObjectInfo[];
    nextContinuationToken?: string;
  } | null>(null);
  const [objectSearch, setObjectSearch] = useState("");
  const selectedProfileResults = objectResults?.profileId === selectedProfileId ? objectResults : null;
  const objects = selectedProfileResults?.objects ?? [];
  const nextContinuationToken = selectedProfileResults?.nextContinuationToken;
  const [busyActions, setBusyActions] = useState<Set<string>>(() => new Set());

  const selectedProfile = useMemo(
    () => profiles.find((profile) => profile.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId],
  );

  const isBusy = useCallback(
    (key: string) => busyActions.has(key),
    [busyActions],
  );

  const runBusy = useCallback(
    async (key: string, action: () => Promise<void>) => {
      setBusyActions((current) => new Set(current).add(key));
      try {
        await action();
      } catch (error) {
        toast.error(messageOf(error));
      } finally {
        setBusyActions((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
    },
    [],
  );

  const refreshProfiles = useCallback(async () => {
    const data = await api<{ profiles: PublicOssProfile[]; sharedProfiles: DashboardOssProfile[]; imports: IncomingProfileInvitation[] }>("/api/oss-profiles");
    const profiles = [...data.profiles, ...data.sharedProfiles];
    setProfiles(profiles);
    setImports(data.imports);
    setSelectedProfileId((current) => {
      if (current && profiles.some((profile) => profile.id === current)) {
        return current;
      }
      return (
        profiles.find((profile) => profile.isDefault)?.id ??
        profiles[0]?.id ??
        ""
      );
    });
  }, []);

  const refreshLinks = useCallback(async () => {
    const data = await api<{ links: LinkResponse[]; unavailableSources: string[] }>("/api/links");
    setLinks(data.links);
    setUnavailableSources(data.unavailableSources);
  }, []);

  const refreshApiKeys = useCallback(() =>
    queryClient.invalidateQueries({ queryKey: ["api-keys", user.id] }),
    [queryClient, user.id],
  );

  const refreshAll = useCallback(async () => {
    await runBusy("refresh", async () => {
      await Promise.all([refreshProfiles(), refreshLinks(), refreshApiKeys()]);
    });
  }, [refreshApiKeys, refreshLinks, refreshProfiles, runBusy]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshAll();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshAll]);

  async function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProfileId) {
      toast.error("Create an OSS profile first.");
      return;
    }

    await runBusy("create-link", async () => {
      const payload = {
        profileId: selectedProfileId,
        objectKey,
        validForSeconds:
          validForSeconds === "Permanent" ? null : Number(validForSeconds),
        maxDownloads: maxDownloads ? Number(maxDownloads) : null,
        downloadFilename: downloadFilename || null,
      };
      const data = await api<{ link: LinkResponse; url: string }>(
        "/api/links",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      );
      setLinks((current) => [data.link, ...current]);
      await navigator.clipboard.writeText(data.url);
      toast.success("Download link copied.");
      setObjectKey("");
      setDownloadFilename("");
    });
  }

  async function createArchiveLink({
    objectKeys,
    downloadFilename,
    archiveLayout,
  }: ArchiveCreatePayload) {
    if (!selectedProfileId) {
      toast.error("Create an OSS profile first.");
      return;
    }

    await runBusy("create-archive", async () => {
      const payload = {
        profileId: selectedProfileId,
        objectKeys,
        validForSeconds:
          validForSeconds === "Permanent" ? null : Number(validForSeconds),
        maxDownloads: maxDownloads ? Number(maxDownloads) : null,
        downloadFilename: downloadFilename ?? undefined,
        archiveLayout,
      };
      const data = await api<{ link: LinkResponse; url: string }>(
        "/api/archives",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      );
      setLinks((current) => [data.link, ...current]);
      await navigator.clipboard.writeText(data.url);
      toast.success("ZIP link copied.");
    });
  }

  async function loadObjects(
    next = false,
    queryOverride?: string,
  ) {
    if (!selectedProfileId) {
      return;
    }

    await runBusy(next ? "objects-next" : "objects-search", async () => {
      const requestQuery = queryOverride ?? objectSearch;
      const params = new URLSearchParams({
        profileId: selectedProfileId,
        query: requestQuery,
      });
      if (next && nextContinuationToken) {
        params.set("continuationToken", nextContinuationToken);
      }

      const data = await api<{
        objects: ObjectInfo[];
        isTruncated: boolean;
        nextContinuationToken?: string;
      }>(`/api/objects?${params.toString()}`);
      setObjectResults({
        profileId: selectedProfileId,
        objects: data.objects.filter((obj) => !obj.key.endsWith("/")),
        nextContinuationToken: data.nextContinuationToken,
      });
    });
  }

  function deleteLink(link: LinkResponse) {
    setConfirmOpen(true);
    setConfirmation({
      title: `Delete ${link.objectKey}?`,
      description: "This download link will stop working.",
      action: "Delete",
      triggerId: `delete-link-${link.id}`,
      fallbackId: "cleanup-links",
      submit: async () => {
        await runBusy(`delete-link:${link.id}`, async () => {
          await api(`/api/links/${link.id}/delete`, { method: "POST" });
          setLinks((current) => current.filter((item) => item.id !== link.id));
          setConfirmOpen(false);
          toast.success("Download link deleted.");
        });
      },
    });
  }

  function deleteProfile(profile: PublicOssProfile) {
    setConfirmOpen(true);
    setConfirmation({
      title: `Disable ${profile.name}?`,
      description: "Links and API keys bound to this profile will stop working.",
      action: "Disable",
      triggerId: `profile-actions-${profile.id}`,
      fallbackId: "add-profile",
      submit: async () => {
        await runBusy(`delete-profile:${profile.id}`, async () => {
          await api(`/api/oss-profiles/${profile.id}/disable`, { method: "POST" });
          await Promise.all([refreshProfiles(), refreshLinks(), refreshApiKeys()]);
          setConfirmOpen(false);
          toast.success("OSS profile disabled.");
        });
      },
    });
  }

  async function setDefaultProfile(profile: PublicOssProfile) {
    await runBusy(`default-profile:${profile.id}`, async () => {
      await api(`/api/oss-profiles/${profile.id}/default`, { method: "POST" });
      await refreshProfiles();
      toast.success("Default profile updated.");
    });
  }

  async function testProfile(profile: PublicOssProfile) {
    await runBusy(`test-profile:${profile.id}`, async () => {
      await api(`/api/oss-profiles/${profile.id}/test`, { method: "POST" });
      toast.success("Bucket access verified.");
    });
  }

  async function copyLink(url: string, id: string) {
    await runBusy(`copy-link:${id}`, async () => {
      await navigator.clipboard.writeText(url);
      toast.success("Download link copied.");
    });
  }

  async function cleanupLinks() {
    await runBusy("cleanup-links", async () => {
      const data = await api<{ deletedCount: number; sharingInstanceUnavailable: boolean }>("/api/links/cleanup", {
        method: "POST",
      });
      await refreshLinks();
      toast.success(`${data.deletedCount} inactive links archived.`);
      if (data.sharingInstanceUnavailable) toast.error("Some sharing instances could not clean up their links.");
    });
  }

  function openNewProfile() {
    setEditingProfile(null);
    setProfileDialogOpen(true);
  }

  function openEditProfile(profile: PublicOssProfile) {
    setEditingProfile(profile);
    setProfileDialogOpen(true);
  }

  function openObjectBrowser() {
    const initialQuery = objectKey;
    setObjectResults(null);
    setObjectSearch(initialQuery);
    setObjectDialogOpen(true);
    void loadObjects(false, initialQuery);
  }

  function searchArchiveObjects() {
    void loadObjects(false, objectSearch);
  }

  const isDark = resolvedTheme === "dark";

  return (
    <main className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold">S3 Signer</h1>
            <p className="truncate text-sm text-muted-foreground">
              {user.name}
              {user.email ? ` · ${user.email}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    onClick={() => refreshAll()}
                    disabled={isBusy("refresh")}
                  />
                }
              >
                <BusyIcon busy={isBusy("refresh")} idle={<RefreshCwIcon />} />
                <span className="sr-only">Refresh</span>
              </TooltipTrigger>
              <TooltipContent>Refresh</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    onClick={() => setTheme(isDark ? "light" : "dark")}
                  />
                }
              >
                {isDark ? <SunIcon /> : <MoonIcon />}
                <span className="sr-only">Toggle theme</span>
              </TooltipTrigger>
              <TooltipContent>Toggle theme</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    onClick={() =>
                      runBusy("sign-out", async () => {
                        await signOut();
                      })
                    }
                    disabled={isBusy("sign-out")}
                  />
                }
              >
                <BusyIcon busy={isBusy("sign-out")} idle={<LogOutIcon />} />
                <span className="sr-only">Sign out</span>
              </TooltipTrigger>
              <TooltipContent>Sign out</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <Tabs defaultValue={initialTab}>
          <TabsList className="max-[359px]:[&>button]:text-xs">
            <TabsTrigger value="create">Generate</TabsTrigger>
            <TabsTrigger value="profiles">OSS Profiles</TabsTrigger>
            <TabsTrigger value="api-keys">API Key</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>

          <TabsContent value="create">
            <GenerateLinkPanel
              profiles={profiles}
              selectedProfileId={selectedProfileId}
              selectedProfile={selectedProfile}
              objects={objects}
              objectKey={objectKey}
              objectSearch={objectSearch}
              validForSeconds={validForSeconds}
              maxDownloads={maxDownloads}
              downloadFilename={downloadFilename}
              isObjectSearchBusy={isBusy("objects-search") || isBusy("objects-next")}
              isSingleLinkBusy={isBusy("create-link")}
              isArchiveBusy={isBusy("create-archive")}
              onProfileChange={setSelectedProfileId}
              onObjectKeyChange={setObjectKey}
              onObjectSearchChange={setObjectSearch}
              onValidForSecondsChange={setValidForSeconds}
              onMaxDownloadsChange={setMaxDownloads}
              onDownloadFilenameChange={setDownloadFilename}
              onOpenProfile={openNewProfile}
              onOpenObjectBrowser={openObjectBrowser}
              onSearchArchiveObjects={searchArchiveObjects}
              onCreateSingleLink={createLink}
              onCreateArchiveLink={createArchiveLink}
            />
          </TabsContent>

          <TabsContent value="profiles">
            <ProfilesPanel
              profiles={profiles}
              imports={imports}
              refreshProfiles={refreshProfiles}
              openNewProfile={openNewProfile}
              openEditProfile={openEditProfile}
              testProfile={testProfile}
              setDefaultProfile={setDefaultProfile}
              deleteProfile={deleteProfile}
              isBusy={isBusy}
            />
          </TabsContent>

          <TabsContent value="api-keys">
            <ApiKeysPanel profiles={ownedProfiles} ownerId={user.id} />
          </TabsContent>

          <TabsContent value="history">
            <HistoryPanel
              links={links}
              unavailableSources={unavailableSources}
              cleanupLinks={cleanupLinks}
              copyLink={copyLink}
              deleteLink={deleteLink}
              isBusy={isBusy}
            />
          </TabsContent>
        </Tabs>
      </div>

      {profileDialogOpen && (
        <ProfileDialog
          editingProfile={editingProfile}
          onClose={() => setProfileDialogOpen(false)}
          onSaved={async (id) => {
            await Promise.all([refreshProfiles(), refreshApiKeys()]);
            setSelectedProfileId(id);
          }}
        />
      )}

      {confirmation && (
        <ConfirmActionDialog
          confirmation={confirmation}
          busy={[...busyActions].some((key) => key.startsWith("delete-"))}
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onClosed={() => setConfirmation(null)}
        />
      )}

      <ObjectBrowserDialog
        open={objectDialogOpen}
        selectedProfile={selectedProfile}
        objectSearch={objectSearch}
        objects={objects}
        nextContinuationToken={nextContinuationToken}
        isObjectSearchBusy={isBusy("objects-search") || isBusy("objects-next")}
        onOpenChange={setObjectDialogOpen}
        onObjectSearchChange={setObjectSearch}
        onSearch={searchArchiveObjects}
        onNextPage={() => loadObjects(true)}
        onSelect={(objectKey) => {
          setObjectKey(objectKey);
          setObjectDialogOpen(false);
        }}
      />
    </main>
  );

}
