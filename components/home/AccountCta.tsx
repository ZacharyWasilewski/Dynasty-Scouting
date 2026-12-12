"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/Button";

/** The "Your workspace" call to action: sign-up for visitors, a way into My Stuff once signed in. */
export function AccountCta() {
  const { user, loading } = useAuth();
  if (!loading && user) {
    return (
      <div className="mt-8 border-t border-border pt-6">
        <p className="font-display text-lg font-semibold text-ink">You&apos;re signed in.</p>
        <p className="mt-2 text-sm leading-relaxed text-ink-tertiary">Your watchlist, Big Boards and mock drafts are saved to your account.</p>
        <Button href="/my-stuff" className="mt-5 w-full sm:w-auto">Go to My Stuff</Button>
      </div>
    );
  }
  return (
    <div className="mt-8 border-t border-border pt-6">
      <p className="font-display text-lg font-semibold text-ink">Ready when you are.</p>
      <p className="mt-2 text-sm leading-relaxed text-ink-tertiary">Free to create. No credit card or waiting period.</p>
      <Button href="/signup" className="mt-5 w-full sm:w-auto">Create your account</Button>
      <Link href="/login" className="relative after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-[''] mt-3 block text-xs text-ink-tertiary hover:text-ink hover:underline">
        Already have one? Log in
      </Link>
    </div>
  );
}
