import { useRef } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FieldError } from "@/components/ui/field";

export interface Confirmation {
  title: string;
  description: string;
  action: string;
  triggerId: string;
  fallbackId: string;
  submit: () => Promise<void>;
}

export function ConfirmActionDialog({ confirmation, open, busy, error, onClose, onClosed }: {
  confirmation: Confirmation;
  open: boolean;
  busy: boolean;
  error?: string | null;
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
          <AlertDialogTitle className="wrap-anywhere">{confirmation.title}</AlertDialogTitle>
          <AlertDialogDescription>{confirmation.description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <FieldError>{error}</FieldError>}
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
