import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { CheckCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldSet, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api, messageOf } from "@/app/dashboard-utils";
import type { PublicOssProfile } from "@/lib/types";
import { BusyIcon } from "@/app/generate-link-shared";

interface ProfileFormState {
  name: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  forcePathStyle: boolean;
  isDefault: boolean;
}

const defaultProfileForm: ProfileFormState = {
  name: "",
  endpoint: "https://s3.oss-cn-hangzhou.aliyuncs.com",
  region: "oss-cn-hangzhou",
  bucket: "",
  accessKeyId: "",
  secretAccessKey: "",
  sessionToken: "",
  forcePathStyle: false,
  isDefault: false,
};

export function ProfileDialog({ editingProfile, onClose, onSaved }: {
  editingProfile: PublicOssProfile | null;
  onClose: () => void;
  onSaved: (id: string) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [profileForm, setProfileForm] = useState<ProfileFormState>(() => editingProfile ? ({
      name: editingProfile.name,
      endpoint: editingProfile.endpoint,
      region: editingProfile.region,
      bucket: editingProfile.bucket,
      accessKeyId: editingProfile.accessKeyId,
      secretAccessKey: "",
      sessionToken: "",
      forcePathStyle: editingProfile.forcePathStyle,
      isDefault: editingProfile.isDefault,
    }) : defaultProfileForm);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...profileForm,
        sessionToken: profileForm.sessionToken || null,
      };
      const path = editingProfile
        ? `/api/oss-profiles/${editingProfile.id}`
        : "/api/oss-profiles";
      const data = await api<{ profile: PublicOssProfile }>(path, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      await onSaved(data.profile.id);
      toast.success(editingProfile ? "OSS profile updated." : "OSS profile saved.");
      onClose();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  function setProfileFormField<T extends keyof ProfileFormState>(
    key: T,
    value: ProfileFormState[T],
  ) {
    setProfileForm((current) => ({ ...current, [key]: value }));
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={saveProfile}>
          <DialogHeader>
            <DialogTitle>
              {editingProfile ? "Edit OSS Profile" : "Add OSS Profile"}
            </DialogTitle>
            <DialogDescription>
              S3-compatible credentials are encrypted before storage.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <FieldGroup>
              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="profile-name">Name</FieldLabel>
                  <Input id="profile-name"
                    value={profileForm.name}
                    onChange={(event) =>
                      setProfileFormField("name", event.target.value)
                    }
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="profile-bucket">Bucket</FieldLabel>
                  <Input id="profile-bucket"
                    value={profileForm.bucket}
                    onChange={(event) =>
                      setProfileFormField("bucket", event.target.value)
                    }
                    required
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="profile-endpoint">Endpoint</FieldLabel>
                <Input id="profile-endpoint"
                  value={profileForm.endpoint}
                  onChange={(event) =>
                    setProfileFormField("endpoint", event.target.value)
                  }
                  required
                />
              </Field>
              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="profile-region">Region</FieldLabel>
                  <Input id="profile-region"
                    value={profileForm.region}
                    onChange={(event) =>
                      setProfileFormField("region", event.target.value)
                    }
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="profile-accessKeyId">Access key ID</FieldLabel>
                  <Input id="profile-accessKeyId"
                    value={profileForm.accessKeyId}
                    onChange={(event) =>
                      setProfileFormField("accessKeyId", event.target.value)
                    }
                    required
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="profile-secretAccessKey">Secret access key</FieldLabel>
                <Input id="profile-secretAccessKey"
                  value={profileForm.secretAccessKey}
                  onChange={(event) =>
                    setProfileFormField("secretAccessKey", event.target.value)
                  }
                  type="password"
                  required={!editingProfile}
                  placeholder={editingProfile ? "Unchanged" : undefined}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="profile-sessionToken">Session token</FieldLabel>
                <Input id="profile-sessionToken"
                  value={profileForm.sessionToken}
                  onChange={(event) =>
                    setProfileFormField("sessionToken", event.target.value)
                  }
                  type="password"
                  placeholder="Optional"
                />
              </Field>
              <FieldSet>
                <Field orientation="horizontal">
                  <Switch
                    aria-label="Force path style"
                    checked={profileForm.forcePathStyle}
                    onCheckedChange={(checked) =>
                      setProfileFormField("forcePathStyle", checked)
                    }
                  />
                  <FieldContent>
                    <FieldTitle>Force path style</FieldTitle>
                    <FieldDescription>
                      Use only when your S3-compatible endpoint requires it.
                    </FieldDescription>
                  </FieldContent>
                </Field>
                {!editingProfile && (
                  <Field orientation="horizontal">
                    <Switch
                      aria-label="Default profile"
                      checked={profileForm.isDefault}
                      onCheckedChange={(checked) =>
                        setProfileFormField("isDefault", checked)
                      }
                    />
                    <FieldContent>
                      <FieldTitle>Default profile</FieldTitle>
                      <FieldDescription>
                        New links start with this profile selected.
                      </FieldDescription>
                    </FieldContent>
                  </Field>
                )}
              </FieldSet>
            </FieldGroup>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onClose()}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              <BusyIcon
                busy={saving}
                idle={<CheckCircleIcon data-icon="inline-start" />}
              />
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
