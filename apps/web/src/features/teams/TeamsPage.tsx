import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { keys, useCan, useMemberNames, useOverview, useTeams } from "@/lib/queries";
import { Button, Dialog, DialogActions, Empty, ErrorNote, Field, FormError, Input, Page, PageHeader, RowLink, Rows, RowsSkeleton, Textarea, useToast } from "@/components/ui";

type EditableTeam = { id: string; name: string; description: string };

function TeamForm({ onClose, team }: { onClose: () => void; team?: EditableTeam }) {
  const [name, setName] = useState(team?.name ?? "");
  const [description, setDescription] = useState(team?.description ?? "");
  const qc = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => (team ? api.patch(`/teams/${team.id}`, { name, description }) : api.post("/teams", { name, description })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.teams });
      toast(team ? "Team saved" : "Team created");
      onClose();
    },
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Field label="Name" htmlFor="team-name">
        <Input id="team-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="DevOps" />
      </Field>
      <Field label="Description" htmlFor="team-desc" hint="Optional.">
        <Textarea id="team-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      {save.error && <FormError>{errorMessage(save.error)}</FormError>}
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={save.isPending || !name.trim()}>
          {team ? "Save" : "Create team"}
        </Button>
      </DialogActions>
    </form>
  );
}

export function TeamDialog({ open, onClose, team }: { open: boolean; onClose: () => void; team?: EditableTeam }) {
  return (
    <Dialog open={open} onClose={onClose} title={team ? "Edit team" : "New team"}>
      <TeamForm onClose={onClose} team={team} />
    </Dialog>
  );
}

export function TeamsPage() {
  const { data, isLoading, error, refetch } = useTeams();
  const { data: overview } = useOverview();
  const name = useMemberNames();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const add = can("manage_teams") && (
    <Button variant="primary" onClick={() => setOpen(true)}>
      Add team
    </Button>
  );
  return (
    <Page>
      <PageHeader title="Teams" lead="Group people and schedules, each with its own Discord channel." actions={add} />
      {isLoading && <RowsSkeleton rows={3} />}
      {error && <ErrorNote error={error} retry={() => refetch()} />}
      {data?.length === 0 && (
        <Empty title="No teams yet" action={add || undefined}>
          Teams are optional. They help when several groups each run their own rotation.
        </Empty>
      )}
      {data && data.length > 0 && (
        <Rows>
          {data.map((t) => {
            const onCall = (overview?.schedules ?? []).filter((s) => s.team_id === t.id && s.on_call.primary);
            const names = Array.from(new Set(onCall.map((s) => name(s.on_call.primary!.user_id))));
            return (
              <li key={t.id}>
                <RowLink to={`/teams/${t.id}`} className="grid gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center">
                  <span className="min-w-0">
                    <span className="block font-medium wrap-anywhere">{t.name}</span>
                    {t.description && <span className="line-clamp-2 text-sm text-ink-soft">{t.description}</span>}
                  </span>
                  <span className="text-sm text-ink-soft">
                    {t.member_ids.length} {t.member_ids.length === 1 ? "person" : "people"} · {t.active_schedule_count} active {t.active_schedule_count === 1 ? "schedule" : "schedules"}
                  </span>
                  <span className="text-sm text-ink-soft wrap-anywhere">{names.length ? `On call: ${names.join(", ")}` : "Nobody on call"}</span>
                </RowLink>
              </li>
            );
          })}
        </Rows>
      )}
      <TeamDialog open={open} onClose={() => setOpen(false)} />
    </Page>
  );
}
