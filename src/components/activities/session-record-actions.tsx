"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { requestJson } from "@/lib/request-json";

export function SessionRecordActions({ activityId, archived, afterDelete }: {
  activityId: number;
  archived: boolean;
  afterDelete?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const base = `/api/activities/${activityId}`;

  async function apply() {
    setPending(true);
    const result = archived
      ? await requestJson("DELETE", `${base}/permanent`)
      : await requestJson("POST", `${base}/archive`);
    setPending(false);
    if (!result.ok) {
      toast({ variant: "error", title: "Could not update the session", description: result.error.message });
      return;
    }
    setConfirm(false);
    toast({ title: archived ? "Session permanently deleted" : "Session archived" });
    if (archived && afterDelete) router.replace(afterDelete);
    router.refresh();
  }

  return (
    <>
      {archived && (
        <ActionButton url={`${base}/restore`} successTitle="Session restored" variant="outline" size="sm" disabled={pending}>
          Restore
        </ActionButton>
      )}
      <Button
        variant="ghost"
        size="sm"
        className={archived ? "text-destructive" : undefined}
        disabled={pending}
        onClick={() => setConfirm(true)}
      >
        {archived ? "Permanently delete" : "Archive"}
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={archived ? "Permanently delete this session?" : "Archive this session?"}
        description={archived
          ? "This permanently removes this session’s participants, submissions, scores, and question snapshot. Other sessions keep their records."
          : "This moves the session into Archived history. You can still view its records and restore it to Closed sessions."}
        confirmLabel={archived ? "Permanently delete" : "Archive session"}
        pending={pending}
        onConfirm={apply}
      />
    </>
  );
}
