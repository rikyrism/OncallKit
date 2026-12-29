import { useNavigate } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "@/lib/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/queries";
import type { PendingInvitation } from "@/lib/types";
import { Button, Field, FormError, Input, Rows, Select, useToast } from "@/components/ui";
import { AuthShell } from "./AuthShell";
import { allTimezones, browserTimezone } from "@/lib/time";

const schema = z.object({
  name: z.string().trim().min(1, "Name your organization").max(120, "Use at most 120 characters"),
  timezone: z.string().min(1),
});

export function SetupPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const invitations = useQuery({ queryKey: ["my-invitations"], queryFn: () => api.get<PendingInvitation[]>("/me/invitations") });
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { name: "", timezone: browserTimezone() } });

  const create = useMutation({
    mutationFn: (v: z.infer<typeof schema>) => api.post("/organizations", v),
    onSuccess: async () => {
      await qc.invalidateQueries();
      toast("Organization created");
      navigate("/");
    },
  });
  const accept = useMutation({
    mutationFn: (id: string) => api.post("/invitations/accept", { id }),
    onSuccess: async () => {
      await qc.invalidateQueries();
      navigate("/");
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });

  return (
    <AuthShell>
      <div className="flex w-full max-w-md flex-col gap-6">
        <div className="rise text-center">
          <h1 className="text-title font-semibold wrap-anywhere">Welcome, {me?.user.display_name}</h1>
          <p className="mt-2 text-ink-soft">People, schedules and Discord channels live in an organization. Join one, or start your own.</p>
        </div>
        {(invitations.data?.length ?? 0) > 0 && (
          <Rows label="Invitations">
            {invitations.data!.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <span className="min-w-0">
                  <span className="block font-medium wrap-anywhere">{inv.organization_name}</span>
                  <span className="block text-sm text-ink-soft">Invited you as {inv.role}</span>
                </span>
                <Button variant="primary" size="sm" onClick={() => accept.mutate(inv.id)} disabled={accept.isPending}>
                  Join
                </Button>
              </li>
            ))}
          </Rows>
        )}
        {me?.can_create_organization ? (
          <form onSubmit={form.handleSubmit((v) => create.mutate(v))} className="rise rise-2 card flex flex-col gap-4 p-5 sm:p-6" noValidate>
            <h2 className="text-lg font-semibold">Create an organization</h2>
            <Field label="Name" htmlFor="org-name" error={form.formState.errors.name?.message}>
              <Input id="org-name" placeholder="Acme Platform" aria-invalid={!!form.formState.errors.name} {...form.register("name")} />
            </Field>
            <Field label="Default timezone" htmlFor="org-tz" hint="New schedules start in this timezone. Each can use its own.">
              <Select id="org-tz" {...form.register("timezone")}>
                {allTimezones().map((tz) => (
                  <option key={tz}>{tz}</option>
                ))}
              </Select>
            </Field>
            {create.error && <FormError>{errorMessage(create.error)}</FormError>}
            <Button type="submit" variant="primary" disabled={create.isPending}>
              Create organization
            </Button>
          </form>
        ) : (
          <div className="rise rise-2 card p-6 text-center">
            <h2 className="text-lg font-semibold">Waiting for an invitation</h2>
            <p className="mt-1.5 text-ink-soft">
              On this server only administrators create organizations. Ask one to invite <strong className="font-medium text-ink wrap-anywhere">{me?.user.email}</strong>; the invitation will
              appear here.
            </p>
          </div>
        )}
      </div>
    </AuthShell>
  );
}
