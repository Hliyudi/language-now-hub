import { useState } from "react";
import { Plus, Loader2, Check, X } from "lucide-react";
import { toast } from "sonner";
import { languagesService } from "@/services/languages.service";

// Inline "+ Add language" control shared by the Add Student / Add Teacher language
// pickers — persists the new language via the API so it shows up for both immediately,
// then hands the new name back to the caller (to refetch the list and pre-select it).
export function AddLanguageButton({ onAdded, disabled }: { onAdded: (name: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const name = value.trim();
    if (!name) return;
    setSaving(true);
    try {
      await languagesService.add(name);
      toast.success(`"${name}" added to the language list`);
      onAdded(name);
      setValue("");
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add language");
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-dashed border-border text-xs font-medium text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors disabled:opacity-60"
      >
        <Plus size={12} /> Add language
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); void submit(); }
          if (e.key === "Escape") { setOpen(false); setValue(""); }
        }}
        placeholder="e.g. French"
        disabled={saving}
        className="h-8 px-2 w-28 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
      />
      <button
        type="button"
        onClick={submit}
        disabled={saving || !value.trim()}
        className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
        aria-label="Confirm new language"
      >
        {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
      </button>
      <button
        type="button"
        onClick={() => { setOpen(false); setValue(""); }}
        disabled={saving}
        className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted disabled:opacity-50"
        aria-label="Cancel"
      >
        <X size={12} />
      </button>
    </div>
  );
}
