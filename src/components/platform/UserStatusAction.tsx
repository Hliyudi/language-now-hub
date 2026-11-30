import { useState } from 'react';
import { Loader2, UserRoundCheck, UserRoundX } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { usersService, type User } from '@/services/users.service';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export function UserStatusAction({ user, onChanged }: { user: User; onChanged: (user: User) => void }) {
  const { user: currentUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (currentUser?.role !== 'admin' || !['teacher', 'student'].includes(user.role)) return null;
  const action = user.disabled ? 'Reactivate' : 'Deactivate';
  const Icon = user.disabled ? UserRoundCheck : UserRoundX;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const updated = await usersService.setDisabled(user.uid, !user.disabled);
      onChanged(updated);
      setOpen(false);
      toast.success(`${user.displayName} ${updated.disabled ? 'deactivated' : 'reactivated'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this account. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!busy) { setOpen(next); setError(null); } }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className={user.disabled ? 'text-emerald-700' : 'text-destructive'}>
          <Icon size={14} className="mr-1.5" />{action}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" onInteractOutside={event => { if (busy) event.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{action} {user.displayName}?</DialogTitle>
          <DialogDescription>
            {user.disabled
              ? 'This account will be able to sign in again with its existing email and password. A new sign-in is required.'
              : 'This account will lose access, including existing sessions. Their profile, credits, assignments and class history will be kept. Existing bookings will remain; future recurring bookings will be skipped while the account is disabled.'}
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant={user.disabled ? 'default' : 'destructive'} disabled={busy} onClick={save}>
            {busy && <Loader2 size={15} className="mr-2 animate-spin" />}Confirm {action.toLowerCase()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
