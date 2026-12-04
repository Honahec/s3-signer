"use client";

import { type ReactNode, useId } from "react";
import { FolderOpenIcon, Loader2Icon } from "lucide-react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DashboardOssProfile } from "@/lib/types";
import type { LinkOptionProps } from "@/app/generate-link-types";

export function ProfileField({
  profiles,
  selectedProfileId,
  onProfileChange,
}: {
  readonly profiles: readonly DashboardOssProfile[];
  readonly selectedProfileId: string;
  readonly onProfileChange: (profileId: string) => void;
}) {
  const id = useId();
  const items = profiles.map((profile) => ({
    value: profile.id,
    label: `${profile.name} · ${profile.bucket}${"sharedBy" in profile ? " · Shared" : ""}`,
  }));
  return (
    <Field>
      <FieldLabel htmlFor={id}>OSS profile</FieldLabel>
      <Select
        items={items}
        value={selectedProfileId || null}
        onValueChange={(value) => onProfileChange(value ?? "")}
      >
        <SelectTrigger id={id} className="w-full min-w-0">
          <SelectValue className="min-w-0" placeholder="Select profile" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map(({ value, label }) => (
              <SelectItem key={value} value={value} label={label}>
                <span className="whitespace-normal wrap-anywhere">{label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

export function ObjectKeyField({
  objectKey,
  selectedProfileId,
  isObjectSearchBusy,
  onObjectKeyChange,
  onOpenObjectBrowser,
}: {
  readonly objectKey: string;
  readonly selectedProfileId: string;
  readonly isObjectSearchBusy: boolean;
  readonly onObjectKeyChange: (objectKey: string) => void;
  readonly onOpenObjectBrowser: () => void;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Object key</FieldLabel>
      <InputGroup>
        <InputGroupInput id={id}
          value={objectKey}
          onChange={(event) => onObjectKeyChange(event.target.value)}
          placeholder="archives/report.zip"
          required
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            onClick={onOpenObjectBrowser}
            disabled={!selectedProfileId || isObjectSearchBusy}
          >
            <BusyIcon
              busy={isObjectSearchBusy}
              idle={<FolderOpenIcon data-icon="inline-start" />}
            />
            Browse
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
}

const validityOptions = [
  { value: "3600", label: "1 hour" },
  { value: "86400", label: "1 day" },
  { value: "604800", label: "7 days" },
  { value: "2592000", label: "30 days" },
];

const permanent = { value: "Permanent", label: "Permanent" };

export function ValidityField({
  value,
  onValueChange,
  allowPermanent = true,
}: {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly allowPermanent?: boolean;
}) {
  const labelId = useId();
  const options = allowPermanent ? [...validityOptions, permanent] : validityOptions;
  return (
    <Field>
      <FieldLabel id={labelId}>Valid for</FieldLabel>
      <Select
        items={options}
        value={value}
        onValueChange={(next) => onValueChange(next ?? value)}
      >
        <SelectTrigger className="w-full" aria-labelledby={labelId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map(({ value, label }) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

export function LinkOptions({
  validForSeconds,
  maxDownloads,
  downloadFilename,
  filenamePlaceholder,
  onValidForSecondsChange,
  onMaxDownloadsChange,
  onDownloadFilenameChange,
}: LinkOptionProps) {
  const downloadsId = useId();
  const filenameId = useId();
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <ValidityField value={validForSeconds} onValueChange={onValidForSecondsChange} />
      <Field>
        <FieldLabel htmlFor={downloadsId}>Max downloads</FieldLabel>
        <Input id={downloadsId}
          value={maxDownloads}
          onChange={(event) => onMaxDownloadsChange(event.target.value)}
          inputMode="numeric"
          placeholder="Unlimited"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={filenameId}>Filename</FieldLabel>
        <Input id={filenameId}
          value={downloadFilename}
          onChange={(event) => onDownloadFilenameChange(event.target.value)}
          placeholder={filenamePlaceholder}
        />
      </Field>
    </div>
  );
}

export function BusyIcon({
  busy,
  idle,
}: {
  readonly busy: boolean;
  readonly idle: ReactNode;
}) {
  if (busy) {
    return <Loader2Icon data-icon="inline-start" className="animate-spin" />;
  }

  return idle;
}
