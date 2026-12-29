import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { keys, refreshSchedules, useCan, useMemberNames, useMembers, useSchedules } from "@/lib/queries";
import type { Team } from "@/lib/types";
import { Button, ConfirmDialog, ErrorNote, Page, PageHeader, Panel, RowsSkeleton, Select, useToast } from "@/components/ui";
import { Person } from "@/components/person";
import { formatDateTime } from "@/lib/time";
import { TeamDialog } from "./TeamsPage";

export function TeamDetailPage() {
  const { id = "" } = useParams();
  const can = useCan();
  const name = useMemberNames();
  const members = useMembers();
  const schedules = useSchedules();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const team = useQuery({ queryKey: [...keys.teams, id], queryFn: () => api.get<Team>(`/teams/${id}`) });
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);

  const setMembers = useMutation({
    mutationFn: (member_ids: string[]) => api.patch(`/teams/${id}`, { member_ids }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.teams });
      await qc.invalidateQueries({ queryKey: keys.members });
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/teams/${id}`),
    onSuccess: async () => {
      toast("Team deleted");
      navigate("/teams");
      // Its schedules lose their team and its integrations are gone.
      qc.removeQueries({ queryKey: [...keys.teams, id] });
      await Promise.all([qc.invalidateQueries({ queryKey: keys.teams }), refreshSchedules(qc), qc.invalidateQueries({ queryKey: keys.integrations })]);
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });

  if (team.isLoading) return <RowsSkeleton />;
  if (!team.data) return <ErrorNote error={team.error ?? new Error("Team not found")} />;
  const t = team.data;
  const teamSchedules = (schedules.data ?? []).filter((s) => s.team_id === id);
  const outside = (members.data ?? []).filter((m) => !t.member_ids.includes(m.user_id));
  const manage = can("manage_teams");

  return (
    <Page>
      <PageHeader
        eyebrow={
          <Link to="/teams" className="link">
            Teams
          </Link>
        }
        title={t.name}
        lead={t.description || undefined}
        actions={
          manage && (
            <>
              <Button onClick={() => setEdit(true)}>Edit</Button>
              <Button variant="ghost" onClick={() => setDel(true)}>
                Delete
              </Button>
            </>
          )
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="People">
          {t.member_ids.length === 0 && <p className="text-ink-soft">Nobody is in this team yet.</p>}
          <ul className="flex flex-col gap-3">
            {t.member_ids.map((uid) => (
              <li key={uid} className="flex min-h-9 items-center justify-between gap-4">
                <Person id={uid} name={name(uid)} />
                {manage && (
                  <Button size="sm" variant="ghost" className="-mr-3" disabled={setMembers.isPending} aria-label={`Remove ${name(uid)}`} onClick={() => setMembers.mutate(t.member_ids.filter((x) => x !== uid))}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {manage && outside.length > 0 && (
            <Select aria-label="Add a person" className="mt-5" disabled={setMembers.isPending} value="" onChange={(e) => e.target.value && setMembers.mutate([...t.member_ids, e.target.value])}>
              <option value="">Add a person…</option>
              {outside.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.display_name}
                </option>
              ))}
            </Select>
          )}
        </Panel>
        <Panel title="Schedules">
          {teamSchedules.length === 0 ? (
            <p className="text-ink-soft">No schedules belong to this team.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {teamSchedules.map((s) => (
                <li key={s.id}>
                  <Link to={`/schedules/${s.id}`} className="link font-medium wrap-anywhere">
                    {s.name}
                  </Link>
                  <p className="text-sm text-ink-soft">
                    On call: {s.on_call.primary ? name(s.on_call.primary.user_id) : "nobody"}
                    {s.on_call.next_rotation_at && ` · next ${formatDateTime(s.on_call.next_rotation_at, s.timezone)}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <TeamDialog open={edit} onClose={() => setEdit(false)} team={t} />
      <ConfirmDialog open={del} title={`Delete ${t.name}?`} confirmLabel="Delete team" onClose={() => setDel(false)} onConfirm={() => remove.mutate()} busy={remove.isPending}>
        Its schedules stay, without a team. Team-scoped Discord integrations are deleted.
      </ConfirmDialog>
    </Page>
  );
}
