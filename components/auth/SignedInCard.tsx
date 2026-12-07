"use client";

import { useRouter } from "next/navigation";
import { Container } from "@/components/layout/Container";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/components/auth/AuthProvider";

/** Shown on /login and /signup to someone who is already signed in, instead of an empty form. */
export function SignedInCard() {
  const { user, logout } = useAuth();
  const router = useRouter();
  if (!user) return null;
  return (
    <main className="flex min-h-[calc(100dvh-4rem)] items-center bg-grid-columns py-12">
      <Container className="max-w-md">
        <div className="rounded-xl border border-border bg-surface p-6 shadow-[0_8px_30px_-12px_rgba(20,22,27,0.18)] sm:p-8">
          <h1 className="font-headline text-4xl uppercase leading-none tracking-tight text-ink">You&apos;re logged in</h1>
          <p className="mt-2 break-words text-sm text-ink-secondary">Signed in as {user.email}</p>
          <div className="mt-6 space-y-3">
            <Button href="/my-stuff" className="w-full">Go to My Stuff</Button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.refresh();
              }}
              className="h-11 w-full rounded-lg border border-border-strong bg-surface text-sm font-semibold text-ink-secondary transition-colors hover:text-ink"
            >
              Log out
            </button>
          </div>
        </div>
      </Container>
    </main>
  );
}
