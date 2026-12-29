import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { keys, useCan, useMe, useMembers } from "@/lib/queries";
import type { Invitation, Member, Role } from "@/lib/types";
import { Button, ConfirmDialog, cx, Dialog, DialogActions, ErrorNote, Field, FormError, Input, Page, PageHeader, Panel, Rows, RowsSkeleton, Select, Tag, useToast } from "@/components/ui";
import { Person } from "@/components/person";
import { formatDateTime, browserTimezone } from "@/lib/time";

const ROLE_HELP: Record<Role, string> = {
  owner: "Everything, including organization settings",
  admin: "People, teams, schedules and integrations",
  scheduler: "Create and change schedules",
  member: "View schedules and who is on call",
};

function assignable(myRole: Role | null | undefined): Role[] {
  if (myRole === "owner") return ["admin", "scheduler", "member"];
  if (myRole === "admin") return ["scheduler", "member"];
  return [];
}

function InviteForm({ onClose }: { onClose: () => void }) {
  const { data: me } = useMe();
  const roles = assignable(me?.role);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [link, setLink] = useState<string | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const invite = useMutation({
    mutationFn: () => api.post<{ invite_url: string }>("/invitations", { email, role }),
    onSuccess: async (r) => {
      setLink(r.invite_url);
      await qc.invalidateQueries({ queryKey: ["invitations"] });
    },
  });
  return (
    <>
      {link ? (
        <div className="flex flex-col gap-4">
          <p className="text-ink-soft">
            Send this link to <strong className="font-medium text-ink wrap-anywhere">{email}</strong>. It works only for that Google account and expires in 7 days. It is shown once.
          </p>
          <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invitation link" />
          <DialogActions>
            <Button onClick={onClose}>Done</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (await copyText(link)) toast("Link copied");
                else toast("Your browser did not allow copying. Select the link and copy it yourself.", "danger");
              }}
            >
              Copy link
            </Button>
          </DialogActions>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            invite.mutate();
          }}
        >
          <Field label="Email" htmlFor="inv-email" hint="The address they sign in to Google with.">
            <Input id="inv-email" type="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Role" htmlFor="inv-role" hint={ROLE_HELP[role]}>
            <Select id="inv-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
          {invite.error && <FormError>{errorMessage(invite.error)}</FormError>}
          <DialogActions>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={invite.isPending}>
              Create invitation
            </Button>
          </DialogActions>
        </form>
      )}
    </>
  );
}

export function UsersPage() {
  const { data: me } = useMe();
  const can = useCan();
  const members = useMembers();
  const qc = useQueryClient();
  const toast = useToast();
  const invitations = useQuery({ queryKey: ["invitations"], queryFn: () => api.get<Invitation[]>("/invitations"), enabled: can("manage_members") });
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const roles = assignable(me?.role);

  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => api.patch(`/members/${id}`, { role }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.members });
      toast("Role changed");
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/members/${id}`),
    onSuccess: async () => {
      await qc.invalidateQueries();
      toast("Member removed");
      setRemoving(null);
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/invitations/${id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["invitations"] });
      toast("Invitation revoked");
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });

  const [editingDiscord, setEditingDiscord] = useState<Member | null>(null);
  const open = (invitations.data ?? []).filter((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at) > new Date());

  return (
    <Page>
      <PageHeader
        title="Users"
        lead="Everyone here, and what they can do."
        actions={
          can("manage_members") && (
            <Button variant="primary" onClick={() => setInviting(true)}>
              Invite member
            </Button>
          )
        }
      />
      {members.isLoading && <RowsSkeleton />}
      {members.error && <ErrorNote error={members.error} />}
      {members.data && (
        <Rows label="Members">
          {members.data.map((m) => {
            const editable = can("manage_members") && m.role !== "owner" && m.user_id !== me?.user.user_id && roles.includes(m.role as Role);
            const discordEditable = can("manage_members") || m.user_id === me?.user.user_id;
            return (
              <li key={m.user_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 px-5 py-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_9rem_5.5rem] md:px-6">
                <div className={cx("min-w-0", !editable && "max-md:order-first")}>
                  <Person id={m.user_id} name={m.display_name} detail={m.email} />
                </div>
                <div className="flex min-w-0 items-center gap-2 text-sm text-ink-soft max-md:order-last max-md:justify-end">
                  <span className="tabular min-w-0 truncate max-md:hidden" title={`Joined ${formatDateTime(m.joined_at, browserTimezone())}`}>
                    Discord: {m.discord_user_id ?? "not set"}
                  </span>
                  {discordEditable && (
                    <Button size="sm" variant="ghost" className="px-2!" aria-label={`Set Discord id for ${m.display_name}`} onClick={() => setEditingDiscord(m)}>
                      <span className="md:hidden">Discord id</span>
                      <span className="max-md:hidden">{m.discord_user_id ? "Change" : "Set"}</span>
                    </Button>
                  )}
                </div>
                {editable ? (
                  <Select aria-label={`Role for ${m.display_name}`} quiet className="max-md:order-2 max-md:ml-12 max-md:w-32!" value={m.role} onChange={(e) => changeRole.mutate({ id: m.user_id, role: e.target.value as Role })}>
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="max-md:order-2 max-md:pl-12">
                    <Tag tone={m.role === "owner" ? "accent" : "neutral"}>{m.role}</Tag>
                  </span>
                )}
                <span className="-mr-3 text-right max-md:order-1">
                  {editable && (
                    <Button size="sm" variant="ghost" onClick={() => setRemoving({ id: m.user_id, name: m.display_name })}>
                      Remove
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </Rows>
      )}

      {can("manage_members") && open.length > 0 && (
        <Panel title="Open invitations">
          <ul className="flex flex-col gap-3">
            {open.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-medium wrap-anywhere">{i.email}</span>
                  <span className="block text-sm text-ink-soft">
                    {i.role} · expires {formatDateTime(i.expires_at, browserTimezone())}
                  </span>
                </span>
                <Button size="sm" variant="ghost" disabled={revoke.isPending} aria-label={`Revoke the invitation for ${i.email}`} onClick={() => revoke.mutate(i.id)}>
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <DiscordIdDialog member={editingDiscord} onClose={() => setEditingDiscord(null)} />
      <Dialog open={inviting} onClose={() => setInviting(false)} title="Invite someone">
        <InviteForm onClose={() => setInviting(false)} />
      </Dialog>
      <ConfirmDialog open={!!removing} title={`Remove ${removing?.name}?`} confirmLabel="Remove member" onClose={() => setRemoving(null)} onConfirm={() => removing && remove.mutate(removing.id)} busy={remove.isPending}>
        They lose access immediately and are taken out of every rotation from now on. Their past shifts stay in the history.
      </ConfirmDialog>
    </Page>
  );
}

/** Set the Discord user id a member is @mentioned with in notifications. */
function DiscordIdDialog({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const [value, setValue] = useState<string | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const current = value ?? member?.discord_user_id ?? "";
  const close = () => {
    setValue(null);
    save.reset();
    onClose();
  };
  const save = useMutation({
    mutationFn: () => api.put(`/members/${member!.user_id}/discord`, { discord_user_id: current.trim() || null }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.members });
      await qc.invalidateQueries({ queryKey: keys.me });
      toast(current.trim() ? "Discord id saved" : "Discord id removed");
      close();
    },
  });
  return (
    <Dialog open={!!member} onClose={close} title={`Discord id for ${member?.display_name ?? ""}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Field
          label="Discord user id"
          htmlFor="member-discord"
          hint="With Mention people turned on for an integration, this person is tagged when they go on call. In Discord: Settings, Advanced, Developer Mode, then right-click their name and Copy User ID."
        >
          <Input id="member-discord" inputMode="numeric" pattern="[0-9]{5,25}" placeholder="123456789012345678" value={current} onChange={(e) => setValue(e.target.value)} />
        </Field>
        {save.error && <FormError>{errorMessage(save.error)}</FormError>}
        <DialogActions>
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
