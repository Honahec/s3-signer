import { useRef } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface Confirmation {
  title: string;
  description: string;
  action: string;
  triggerId: string;
  fallbackId: string;
  submit: () => Promise<void>;
}

export function ConfirmActionDialog({ confirmation, open, busy, onClose, onClosed }: {
  confirmation: Confirmation;
  open: boolean;
  busy: boolean;
  onClosed: () => void;
  onClose: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={open} onOpenChangeComplete={(open) => !open && onClosed()} onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent initialFocus={cancel} finalFocus={() =>
        document.getElementById(confirmation.triggerId) ?? document.getElementById(confirmation.fallbackId)
      }>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirmation.title}</AlertDialogTitle>
          <AlertDialogDescription>{confirmation.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={confirmation.submit}>
            {confirmation.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
