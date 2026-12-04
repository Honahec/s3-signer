import { CopyIcon, FileIcon, Trash2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDate } from "@/app/dashboard-utils";
import type { LinkResponse } from "@/lib/types";
import { BusyIcon } from "@/app/generate-link-shared";

export function HistoryPanel({
  links,
  unavailableSources,
  cleanupLinks,
  copyLink,
  deleteLink,
  isBusy,
}: {
  links: readonly LinkResponse[];
  unavailableSources: readonly string[];
  cleanupLinks: () => void;
  copyLink: (url: string, id: string) => void;
  deleteLink: (link: LinkResponse) => void;
  isBusy: (key: string) => boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>History</CardTitle>
        <CardDescription>{links.length} recent links</CardDescription>
        <CardAction>
          <Button
            type="button"
            variant="outline"
            size="sm"
            id="cleanup-links"
            onClick={cleanupLinks}
            disabled={isBusy("cleanup-links")}
          >
            <BusyIcon
              busy={isBusy("cleanup-links")}
              idle={<Trash2Icon data-icon="inline-start" />}
            />
            Cleanup
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {unavailableSources.length > 0 && (
          <p role="status" className="wrap-anywhere text-sm text-muted-foreground">
            Link history is currently unavailable from {unavailableSources.join(", ")}.
          </p>
        )}
        {links.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Object</TableHead>
                <TableHead className="hidden md:table-cell">Profile</TableHead>
                <TableHead className="hidden md:table-cell">Expires</TableHead>
                <TableHead className="hidden md:table-cell">Downloads</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {links.map((link) => (
                <TableRow key={link.id}>
                  <TableCell className="whitespace-normal wrap-anywhere md:max-w-80 md:truncate">
                    <div className="font-medium md:truncate">{link.objectKey}</div>
                    <div className="mt-0.5 flex flex-col gap-0.5 text-xs text-muted-foreground md:hidden">
                      <span>{link.profileName}</span>
                      <span>{formatDate(link.validUntil)}</span>
                      <span>
                        {link.downloadsServed}{link.maxDownloads ? ` / ${link.maxDownloads}` : ""}{" "}
                        {link.downloadsServed === 1 && !link.maxDownloads ? "download" : "downloads"}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{link.profileName}</TableCell>
                  <TableCell className="hidden md:table-cell">{formatDate(link.validUntil)}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {link.downloadsServed}
                    {link.maxDownloads ? ` / ${link.maxDownloads}` : ""}
                  </TableCell>
                  <TableCell>
                    <LinkStatus link={link} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              variant="outline"
                              size="icon-xs"
                              onClick={() =>
                                copyLink(link.downloadUrl, link.id)
                              }
                              disabled={link.isShareRevoked || isBusy(`copy-link:${link.id}`)}
                            />
                          }
                        >
                          <BusyIcon
                            busy={isBusy(`copy-link:${link.id}`)}
                            idle={<CopyIcon />}
                          />
                          <span className="sr-only">Copy</span>
                        </TooltipTrigger>
                        <TooltipContent>Copy</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              variant="destructive"
                              size="icon-xs"
                              id={`delete-link-${link.id}`}
                            onClick={() => deleteLink(link)}
                              disabled={isBusy(
                                `delete-link:${link.id}`,
                              )}
                            />
                          }
                        >
                          <BusyIcon
                            busy={isBusy(`delete-link:${link.id}`)}
                            idle={<Trash2Icon />}
                          />
                          <span className="sr-only">Delete</span>
                        </TooltipTrigger>
                        <TooltipContent>Delete</TooltipContent>
                      </Tooltip>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileIcon />
              </EmptyMedia>
              <EmptyTitle>No links yet</EmptyTitle>
              <EmptyDescription>
                Generated links will appear here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}

function LinkStatus({ link }: { link: LinkResponse }) {
  if (link.isShareRevoked) {
    return <Badge variant="destructive">Share revoked</Badge>;
  }
  if (link.isDisabled) {
    return <Badge variant="destructive">Profile disabled</Badge>;
  }
  if (link.isExpired) {
    return <Badge variant="secondary">Inactive</Badge>;
  }
  return <Badge>Active</Badge>;
}
