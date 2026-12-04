import { useState } from "react";
import { KeyRoundIcon, Loader2Icon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DashboardOssProfile, PublicOssProfile } from "@/lib/types";
import { BusyIcon } from "@/app/generate-link-shared";
import { ProfileShareDialog } from "@/app/profile-share-dialog";

export function ProfilesPanel({
  profiles,
  openNewProfile,
  openEditProfile,
  testProfile,
  setDefaultProfile,
  deleteProfile,
  isBusy,
}: {
  profiles: readonly DashboardOssProfile[];
  openNewProfile: () => void;
  openEditProfile: (profile: PublicOssProfile) => void;
  testProfile: (profile: PublicOssProfile) => void;
  setDefaultProfile: (profile: PublicOssProfile) => void;
  deleteProfile: (profile: PublicOssProfile) => void;
  isBusy: (key: string) => boolean;
}) {
  const [sharingProfile, setSharingProfile] = useState<PublicOssProfile | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>OSS Profiles</CardTitle>
        <CardDescription>
          {profiles.length} active {profiles.length === 1 ? "profile" : "profiles"}
        </CardDescription>
        <CardAction>
          <Button type="button" id="add-profile" onClick={openNewProfile}>
            <PlusIcon data-icon="inline-start" />
            Add profile
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {profiles.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden sm:table-cell">Bucket</TableHead>
                <TableHead className="hidden md:table-cell">Endpoint</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((profile) => (
                <TableRow key={profile.id}>
                  <TableCell className="whitespace-normal wrap-anywhere">
                    <div className="font-medium">{profile.name}</div>
                    {"sharedBy" in profile && (
                      <div className="text-xs text-muted-foreground">From {profile.sharedBy}</div>
                    )}
                    <div className="text-xs text-muted-foreground sm:hidden">{profile.bucket}</div>
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate sm:table-cell">{profile.bucket}</TableCell>
                  <TableCell className="hidden max-w-80 truncate md:table-cell">
                    {profile.endpoint}
                  </TableCell>
                  <TableCell>
                    {"sharedBy" in profile ? (
                      <Badge variant="outline">Shared</Badge>
                    ) : profile.isDefault ? (
                      <Badge>Default</Badge>
                    ) : (
                      <Badge variant="secondary">Active</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {!("sharedBy" in profile) && (
                      <ProfileActions
                        profile={profile}
                        onEdit={openEditProfile}
                        onShare={() => {
                          setSharingProfile(profile);
                          setShareOpen(true);
                        }}
                        onTest={testProfile}
                        onDefault={setDefaultProfile}
                        onDelete={deleteProfile}
                        isBusy={isBusy}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KeyRoundIcon />
              </EmptyMedia>
              <EmptyTitle>No OSS profiles</EmptyTitle>
              <EmptyDescription>
                Add a profile to sign download URLs.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" onClick={openNewProfile}>
                <PlusIcon data-icon="inline-start" />
                Add profile
              </Button>
            </EmptyContent>
          </Empty>
        )}
      </CardContent>
      {sharingProfile && (
        <ProfileShareDialog
          profile={sharingProfile}
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          onClosed={() => setSharingProfile(null)}
        />
      )}
    </Card>
  );
}

function ProfileActions({
  profile,
  onEdit,
  onShare,
  onTest,
  onDefault,
  onDelete,
  isBusy,
}: {
  profile: PublicOssProfile;
  onEdit: (profile: PublicOssProfile) => void;
  onShare: () => void;
  onTest: (profile: PublicOssProfile) => void;
  onDefault: (profile: PublicOssProfile) => void;
  onDelete: (profile: PublicOssProfile) => void;
  isBusy: (key: string) => boolean;
}) {
  const testing = isBusy(`test-profile:${profile.id}`);
  const settingDefault = isBusy(`default-profile:${profile.id}`);
  const deleting = isBusy(`delete-profile:${profile.id}`);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            id={`profile-actions-${profile.id}`}
            aria-label={`Open actions for ${profile.name}`}
            variant="ghost"
            size="icon-sm"
            disabled={testing || settingDefault || deleting}
          >
            <BusyIcon
              busy={testing || settingDefault || deleting}
              idle={<MoreHorizontalIcon />}
            />
            <span className="sr-only">Open actions</span>
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => onEdit(profile)}>
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onShare}>Share profile</DropdownMenuItem>
          <DropdownMenuItem disabled={testing} onClick={() => onTest(profile)}>
            {testing && <Loader2Icon className="animate-spin" />}
            Test
          </DropdownMenuItem>
          {!profile.isDefault && (
            <DropdownMenuItem
              disabled={settingDefault}
              onClick={() => onDefault(profile)}
            >
              {settingDefault && <Loader2Icon className="animate-spin" />}
              Set default
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            variant="destructive"
            disabled={deleting}
            onClick={() => onDelete(profile)}
          >
            {deleting && <Loader2Icon className="animate-spin" />}
            Disable
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
