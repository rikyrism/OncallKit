import { useEffect, useRef } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { LinkButton, Loading } from "@/components/ui";
import { AuthShell } from "./AuthShell";

export function InvitePage() {
  const { token = "" } = useParams();
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const accept = useMutation({
    mutationFn: () => api.post("/invitations/accept", { token }),
    onSuccess: async () => {
      await qc.invalidateQueries();
      navigate("/");
    },
  });
  const started = useRef(false);
  useEffect(() => {
    if (me && !started.current) {
      started.current = true;
      accept.mutate();
    }
  }, [me, accept]);

  if (isLoading) return <AuthShell>{null}</AuthShell>;
  if (!me) return <Navigate to={`/login?return_to=${encodeURIComponent(`/invite/${token}`)}`} replace />;

  return (
    <AuthShell>
      {accept.isError ? (
        <div className="max-w-md text-center">
          <h1 className="text-title font-semibold">This invitation did not work</h1>
          <p className="mb-6 mt-2 text-ink-soft">{errorMessage(accept.error)}</p>
          <LinkButton to="/setup">Continue to your account</LinkButton>
        </div>
      ) : (
        <Loading label="Joining the organization" />
      )}
    </AuthShell>
  );
}
