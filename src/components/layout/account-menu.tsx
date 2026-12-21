import { LogOut } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";

export async function AccountMenu() {
  const user = await requireUser();
  return (
    <div className="flex items-center gap-2">
      <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground md:block" title={user.email}>
        {user.email}
      </span>
      <form action={signOut}>
        <Button type="submit" variant="ghost" size="sm" aria-label="Sign out">
          <LogOut aria-hidden /> <span className="md:inline">Sign out</span>
        </Button>
      </form>
    </div>
  );
}
