"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { UserPlus } from "@/components/ui/SiteIcons";
import { Container } from "@/components/layout/Container";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/components/auth/AuthProvider";
import { SignedInCard } from "@/components/auth/SignedInCard";

export default function SignupPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = searchParams.get("redirect") || "/";
  const { setUser, user, loading: authLoading } = useAuth();
  // Set while this form signs someone in, so the redirect isn't replaced by the card.
  const [justSignedIn, setJustSignedIn] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not create account.");
        return;
      }
      setJustSignedIn(true);
      setUser(data.user);
      router.push(redirect);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!authLoading && user && !justSignedIn) return <SignedInCard />;

  return (
    <main className="flex min-h-[calc(100dvh-4rem)] items-center bg-grid-columns py-12">
      <Container className="max-w-md">
        <div className="rounded-xl border border-border bg-surface p-6 shadow-[0_8px_30px_-12px_rgba(20,22,27,0.18)] sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 text-accent">
            <UserPlus className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <h1 className="font-headline text-4xl uppercase leading-none tracking-tight text-ink">
            Create an account
          </h1>
        </div>
        <p className="mt-2 text-sm text-ink-secondary">
          Keep your prospect research and draft preparation together.
        </p>

        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-secondary">
          <li>Save your watchlist and custom class boards.</li>
          <li>Revisit mock drafts completed while logged in.</li>
          <li>Connect your Sleeper team for draft recommendations based on team needs.</li>
        </ul>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="font-headline text-sm uppercase text-ink-tertiary">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-border-strong bg-void px-3 py-0 text-base text-ink placeholder:text-ink-tertiary transition-colors duration-150 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/10"
            />
          </div>
          <div>
            <label htmlFor="password" className="font-headline text-sm uppercase text-ink-tertiary">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-border-strong bg-void px-3 py-0 text-base text-ink placeholder:text-ink-tertiary transition-colors duration-150 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/10"
            />
            <p className="mt-1.5 text-xs text-ink-tertiary">At least 8 characters.</p>
          </div>

          {error && (
            <p className="border border-faller/30 bg-faller/10 px-3 py-2 text-sm text-faller">
              {error}
            </p>
          )}

          <Button type="submit" loading={loading} className="w-full">
            Create account
          </Button>
        </form>

        <p className="mt-4 text-xs leading-relaxed text-ink-secondary">
          Learn what we store, how sharing works, and how to delete your account in our{" "}
          <Link href="/privacy" className="text-accent underline">Privacy &amp; Data Handling</Link> page.
        </p>

        <p className="mt-6 text-center text-sm text-ink-tertiary">
          Already have an account?{" "}
          <Link
            href={`/login${redirect !== "/" ? `?redirect=${encodeURIComponent(redirect)}` : ""}`}
            className="text-accent underline decoration-1 underline-offset-[3px]"
          >
            Log in
          </Link>
        </p>
      </div>
      </Container>
    </main>
  );
}
