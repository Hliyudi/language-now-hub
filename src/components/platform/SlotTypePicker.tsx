import { useState } from "react";
import { Ban, MapPin, Trash2, Video } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { SlotType } from "@/services/availability.service";

export type SlotChoice = SlotType | "blocked" | "remove";

export default function SlotTypePicker({ title, description, hour, allowBlock = false, allowRemove = false, unrestricted = false, onChoose, onClose }: {
  title: string;
  description: string;
  hour: number;
  allowBlock?: boolean;
  allowRemove?: boolean;
  unrestricted?: boolean;
  onChoose: (choice: SlotChoice) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = async (choice: SlotChoice) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await onChoose(choice); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save. Please try again."); }
    finally { setBusy(false); }
  };
  const choices = [
    { value: "virtual" as const, label: "Virtual", icon: Video },
    { value: "in-person" as const, label: "In-Person", icon: MapPin },
    ...(allowBlock ? [{ value: "blocked" as const, label: "Block Time", icon: Ban }] : []),
    ...(allowRemove ? [{ value: "remove" as const, label: "Remove from recurring pattern", icon: Trash2 }] : []),
  ];
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
      <div className="grid gap-2">
        {choices.map(({ value, label, icon: Icon }) => <button key={value}
          disabled={busy || (!unrestricted && value === "in-person" && (hour < 1 || hour > 13))}
          onClick={() => void choose(value)}
          className="flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed">
          <Icon size={16} />{label}
        </button>)}
      </div>
      {!unrestricted && <p className="text-xs text-muted-foreground">In-person: 7:00–20:00. Leave one free hour between virtual and in-person classes for travel.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {busy && <p role="status" className="text-sm text-muted-foreground">Saving…</p>}
    </DialogContent>
  </Dialog>;
}
