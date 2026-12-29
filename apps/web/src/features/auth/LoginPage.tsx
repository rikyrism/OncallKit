import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { Button, buttonClass, Field, FormError, Input } from "@/components/ui";
import { Logo } from "@/app/Logo";
import { AuthShell } from "./AuthShell";

const ERRORS: Record<string, string> = {
  registration_closed: "This server only accepts invited people. Ask an administrator for an invitation, then sign in with the invited address.",
  email_not_verified: "Google has not verified this email address, so it cannot be used to sign in.",
  account_disabled: "This account has been disabled.",
  invalid_state: "The sign-in link expired or was opened in another browser. Please try again.",
  verification_failed: "Google sign-in could not be verified. Please try again.",
  access_denied: "Sign-in was cancelled.",
  not_configured: "Google sign-in is not configured on this server.",
  invalid_request: "The sign-in response was incomplete. Please try again.",
};

function safeReturnTo(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export function LoginPage() {
  const [params] = useSearchParams();
  const returnTo = safeReturnTo(params.get("return_to"));
  const error = params.get("error");
  const { data: me } = useMe();
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api.get<{ google: boolean; dev_login: boolean }>("/auth/providers") });
  const [email, setEmail] = useState("");
  const [devError, setDevError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();

  if (me) return <Navigate to={returnTo} replace />;

  async function devLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setDevError(null);
    try {
      await api.post("/auth/dev/login", { email });
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate(returnTo);
    } catch (err) {
      setDevError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="w-full max-w-sm">
        <div className="rise text-center">
          <Logo className="mx-auto size-14" />
          <h1 className="mt-6 text-title font-semibold">Your on-call, under control.</h1>
          <p className="mt-2 text-ink-soft">Rotations that hand over on time, in every timezone, with Discord told the moment they do.</p>
        </div>

        {/* The sign-in methods arrive from the server; the card keeps their place meanwhile. */}
        <section className="rise rise-2 card mt-8 flex min-h-34 flex-col gap-4 p-5 sm:p-6">
          <h2 className="text-center font-semibold">Sign in</h2>
          {error && <FormError>{ERRORS[error] ?? "Sign-in failed. Please try again."}</FormError>}
          {providers.data?.google !== false && (
            <a
              href={`/api/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`}
              aria-disabled={!providers.data?.google}
              className={buttonClass("primary", "md", "aria-disabled:pointer-events-none aria-disabled:opacity-45")}
            >
              <svg viewBox="0 0 24 24" className="size-4.5" aria-hidden>
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z" />
                <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z" />
                <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
              </svg>
              Continue with Google
            </a>
          )}
          {providers.data && !providers.data.google && !providers.data.dev_login && (
            <p className="text-center text-ink-soft">No sign-in method is configured on this server. See the setup guide in the documentation.</p>
          )}
          {providers.data?.dev_login && (
            <form onSubmit={devLogin} className="flex flex-col gap-3">
              <Field label="Email" htmlFor="dev-email" error={devError ?? undefined} hint="Development sign-in: any address works. Refused in production.">
                <Input
                  id="dev-email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  enterKeyHint="go"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </Field>
              <Button type="submit" variant="primary" disabled={busy}>
                Sign in without Google
              </Button>
            </form>
          )}
        </section>
      </div>
    </AuthShell>
  );
}
