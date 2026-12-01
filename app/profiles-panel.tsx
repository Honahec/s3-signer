import { KeyRoundIcon, Loader2Icon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PublicOssProfile } from "@/lib/types";
import { BusyIcon } from "@/app/generate-link-shared";

export function ProfilesPanel({
  profiles,
  openNewProfile,
  openEditProfile,
  testProfile,
  setDefaultProfile,
  deleteProfile,
  isBusy,
}: {
  profiles: readonly PublicOssProfile[];
  openNewProfile: () => void;
  openEditProfile: (profile: PublicOssProfile) => void;
  testProfile: (profile: PublicOssProfile) => void;
  setDefaultProfile: (profile: PublicOssProfile) => void;
  deleteProfile: (profile: PublicOssProfile) => void;
  isBusy: (key: string) => boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>OSS Profiles</CardTitle>
        <CardDescription>
          {profiles.length} active profiles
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
                <TableHead>Bucket</TableHead>
                <TableHead>Endpoint</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((profile) => (
                <TableRow key={profile.id}>
                  <TableCell className="font-medium">
                    {profile.name}
                  </TableCell>
                  <TableCell>{profile.bucket}</TableCell>
                  <TableCell className="max-w-80 truncate">
                    {profile.endpoint}
                  </TableCell>
                  <TableCell>
                    {profile.isDefault ? (
                      <Badge>Default</Badge>
                    ) : (
                      <Badge variant="secondary">Active</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <ProfileActions
                      profile={profile}
                      onEdit={openEditProfile}
                      onTest={testProfile}
                      onDefault={setDefaultProfile}
                      onDelete={deleteProfile}
                      isBusy={isBusy}
                    />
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
    </Card>
  );
}

function ProfileActions({
  profile,
  onEdit,
  onTest,
  onDefault,
  onDelete,
  isBusy,
}: {
  profile: PublicOssProfile;
  onEdit: (profile: PublicOssProfile) => void;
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
