"use client";

// The student's answer sheet. Only the server decides what is shown: questions appear
// only when the attempt is "ready". Correct answers are never part of this data.
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import { requestJson } from "@/lib/request-json";
import { CTA_CLASSES } from "@/lib/ui-classes";
import type { ExitOutcome } from "@/lib/exit-rules";
import type { StudentActivityDto } from "@/services/student.service";

export function StudentActivity({ view }: { view: StudentActivityDto }) {
  const router = useRouter();
  const { toast } = useToast();
  const [answers, setAnswers] = useState<Record<number, number>>(() =>
    Object.fromEntries(view.savedAnswers.map(({ questionId, choiceId }) => [questionId, choiceId])),
  );
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [now, setNow] = useState(() => Date.parse(view.serverNow));
  const [exitBusy, setExitBusy] = useState(false);
  const [starting, setStarting] = useState(false);

  // Stage 9: pressing Start is the only thing that starts the timer.
  async function startActivity() {
    setStarting(true);
    const result = await requestJson("POST", `/api/student/activities/${view.activity.id}/start`);
    setStarting(false);
    if (!result.ok) {
      toast({ variant: "error", title: "The activity could not be started", description: result.error.message });
      return;
    }
    router.refresh();
  }

  const activityUrl = `/api/student/activities/${view.activity.id}`;
  const attemptNumber = view.attempt.number;
  const deadline = view.attempt.deadline ? Date.parse(view.attempt.deadline) : null;
  const live = view.attempt.state === "ready";
  const expired = deadline !== null && now >= deadline;
  const draftQueue = useRef(Promise.resolve());
  const exitInFlight = useRef(false);
  const submitting = useRef(false);
  const leaving = useRef(false);
  const exitDestination = useRef<"back" | "home" | null>(null);
  const [localExitWarning, setExitWarning] = useState<typeof view.exitWarning | null>(null);
  const exitWarning = view.exitWarning === "pending" && localExitWarning !== "stayed"
    ? "pending"
    : localExitWarning ?? view.exitWarning;

  function answerPayload(selected = answers) {
    return {
      attemptNumber,
      answers: Object.entries(selected).map(([questionId, choiceId]) => ({ questionId: Number(questionId), choiceId })),
    };
  }

  function selectAnswer(questionId: number, choiceId: number) {
    if (submitting.current || exitInFlight.current || expired) return;
    const selected = { ...answers, [questionId]: choiceId };
    setAnswers(selected);
    draftQueue.current = draftQueue.current.then(async () => {
      const result = await requestJson("PATCH", `${activityUrl}/submissions`, answerPayload(selected));
      if (!result.ok) {
        toast({ variant: "error", title: "Your latest draft could not be saved", description: result.error.message });
      }
    });
  }

  function navigate(destination: "back" | "home") {
    leaving.current = true;
    if (destination === "back") window.history.go(-2);
    else router.push("/");
  }

  async function answerExit(event: "navigate" | "stay" | "leave", destination?: "back" | "home") {
    if (exitInFlight.current || submitting.current || leaving.current) return;
    exitInFlight.current = true;
    setExitBusy(true);
    setConfirming(false);
    if (destination) exitDestination.current = destination;
    const result = await requestJson("POST", `${activityUrl}/exit-events`, { event, ...answerPayload() });
    exitInFlight.current = false;
    setExitBusy(false);
    if (!result.ok) {
      toast({ variant: "error", title: "The exit could not be saved", description: result.error.message });
      return;
    }

    const { outcome } = (result.data as { result: { outcome: ExitOutcome } }).result;
    if (outcome === "pending" || outcome === "stayed") {
      setExitWarning(outcome);
      if (outcome === "stayed") exitDestination.current = null;
      return;
    }

    if (outcome === "saved") toast({ title: "Score saved", description: "Your activity has been submitted." });
    const next = exitDestination.current;
    if (next) navigate(next);
    else router.refresh();
  }

  // Keep one extra history entry while the activity is in progress so browser
  // Back waits for the server before navigating to the previous page.
  const handleBack = useEffectEvent((event: PopStateEvent, activityHref: string) => {
    if (leaving.current || window.location.href !== activityHref || event.state?.pollifyGuard) return;
    if (!live) {
      window.history.back();
      return;
    }
    window.history.pushState({ pollifyGuard: true }, "", window.location.href);
    void answerExit("navigate", "back");
  });

  useEffect(() => {
    if (!window.history.state?.pollifyGuard) {
      if (!live) return;
      window.history.pushState({ pollifyGuard: true }, "", window.location.href);
    }
    const activityHref = window.location.href;
    function onBack(event: PopStateEvent) { handleBack(event, activityHref); }
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [live]);

  const reportLeave = useEffectEvent(() => {
    if (leaving.current || submitting.current || exitInFlight.current) return;
    void fetch(`${activityUrl}/exit-events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "left", ...answerPayload() }),
      keepalive: true,
    }).then(() => {
      if (document.visibilityState === "visible" && !leaving.current) router.refresh();
    }).catch(() => undefined);
  });

  useEffect(() => {
    if (!live) return;
    let reported = false;
    function onPageHide() {
      if (reported) return;
      reported = true;
      reportLeave();
    }
    function onVisibility() {
      if (document.visibilityState === "hidden") onPageHide();
      else {
        reported = false;
        router.refresh();
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [live, router]);

  // The server grades the saved draft when the countdown ends and the view reloads.
  useEffect(() => {
    if (!live || deadline === null) return;
    const serverTime = Date.parse(view.serverNow);
    let firstTick: number | undefined;
    let refreshing = false;
    const update = () => {
      const browserTime = performance.now();
      firstTick ??= browserTime;
      const current = serverTime + browserTime - firstTick;
      setNow(current);
      if (current < deadline || refreshing) return;
      refreshing = true;
      void draftQueue.current.then(() => router.refresh());
    };
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [deadline, live, router, view.serverNow]);

  const unanswered = view.questions.filter((q) => answers[q.id] === undefined).length;
  const remainingSeconds = deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));

  async function submit() {
    if (submitting.current || exitInFlight.current || expired) return;
    submitting.current = true;
    setPending(true);
    const result = await requestJson("POST", `${activityUrl}/submissions`, answerPayload());
    submitting.current = false;
    setPending(false);
    setConfirming(false);
    if (!result.ok) {
      toast({ variant: "error", title: "Your answers were not submitted", description: result.error.message });
      router.refresh();
      return;
    }
    toast({ title: "Submitted", description: "Your score is shown below." });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{view.activity.title}</h1>
          <Badge variant={view.activity.status === "OPEN" ? "published" : "draft"}>
            {view.activity.status === "OPEN" ? "Open" : "Closed"}
          </Badge>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Signed in as {view.participant.displayName}</p>
          <Button variant="outline" disabled={pending || exitBusy} onClick={() => {
            if (live) void answerExit("navigate", "home");
            else router.push("/");
          }}>Home</Button>
        </div>
        {view.activity.instructions && (
          <p className="whitespace-pre-line rounded-lg bg-background p-3 text-sm">{view.activity.instructions}</p>
        )}
      </div>

      {view.attempt.state === "ready" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">
              Attempt {view.attempt.number} of {view.activity.maxAttempts}
            </span>
            {remainingSeconds !== null ? (
              <span className="font-medium tabular-nums" aria-live="off">
                {view.activity.durationMinutes ? "Time left" : "Session closes in"}: {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, "0")}
              </span>
            ) : view.activity.closesAt ? (
              <span className="text-muted-foreground">Closes {formatDateTime(view.activity.closesAt)}</span>
            ) : null}
          </div>

          {exitWarning === "pending" && !expired && (
            <Alert role="alert">
              <AlertDescription>
                Going back or Home again will submit your current answers and save your score.
              </AlertDescription>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="outline" disabled={exitBusy || pending} onClick={() => answerExit("stay")}>
                  Stay in activity
                </Button>
                <Button disabled={exitBusy || pending} onClick={() => answerExit("leave", exitDestination.current ?? "home")}>
                  Save score and leave
                </Button>
              </div>
            </Alert>
          )}

          {view.questions.map((q, index) => (
            <Card key={q.id}>
              <CardHeader>
                <CardTitle className="text-base">
                  {index + 1}. {q.questionText}
                </CardTitle>
                <CardDescription>{q.points} {q.points === 1 ? "point" : "points"}</CardDescription>
              </CardHeader>
              <CardContent>
                <fieldset className="space-y-2" disabled={pending || exitBusy || expired}>
                  <legend className="sr-only">Choose one answer for question {index + 1}</legend>
                  {q.choices.map((c) => (
                    <label
                      key={c.id}
                      className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-background p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/10"
                    >
                      <input
                        type="radio"
                        name={`question-${q.id}`}
                        value={c.id}
                        checked={answers[q.id] === c.id}
                        onChange={() => selectAnswer(q.id, c.id)}
                        className="size-5 shrink-0 accent-primary"
                      />
                      <span className="text-sm">{c.choiceText}</span>
                    </label>
                  ))}
                </fieldset>
              </CardContent>
            </Card>
          ))}

          <Button
            className={`${CTA_CLASSES} h-12 w-full text-base`}
            disabled={pending || exitBusy || expired || view.questions.length === 0}
            onClick={() => (unanswered > 0 ? setConfirming(true) : submit())}
          >
            {pending ? "Submitting…" : "Submit answers"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            You can submit once per attempt. Your score is also saved automatically when time runs out or you leave after an exit warning.
          </p>

          <ConfirmDialog
            open={confirming && !expired}
            onOpenChange={setConfirming}
            title="Submit with blank questions?"
            description={`${unanswered} ${unanswered === 1 ? "question is" : "questions are"} unanswered. Unanswered questions score zero. You cannot change your answers after submitting.`}
            confirmLabel="Submit anyway"
            pending={pending}
            onConfirm={submit}
          />
        </>
      )}

      {view.attempt.state === "instructions" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Before you begin</CardTitle>
            <CardDescription>Read these points, then press Start activity when you are ready.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              {view.activity.durationMinutes !== null ? (
                <li>
                  You have {view.activity.durationMinutes} min after pressing Start activity.
                  {view.activity.closesAt && " If the session closes first, your saved answers are submitted then."}
                </li>
              ) : view.activity.closesAt && (
                <li>You can answer until the session closes.</li>
              )}
              <li>Stay on this page while you answer.</li>
              <li>Leaving the page or switching tabs may trigger an exit warning.</li>
              <li>The first attempt to go back or Home shows a warning. Leaving again submits your current answers.</li>
              <li>If time runs out, your saved answers are submitted automatically.</li>
            </ol>
            <Button className={`${CTA_CLASSES} h-12 w-full text-base`} disabled={starting} onClick={startActivity}>
              {starting ? "Starting…" : "Start activity"}
            </Button>
          </CardContent>
        </Card>
      )}

      {view.attempt.state === "timeUp" && (
        <Alert>
          <AlertDescription>
            Your time for this attempt has run out, so the questions are no longer available. Ask your instructor if you need help.
          </AlertDescription>
        </Alert>
      )}

      {view.attempt.state === "finished" && (
        <Alert>
          <AlertDescription>You have submitted all the attempts allowed for this activity.</AlertDescription>
        </Alert>
      )}

      {view.attempt.state === "closed" && (
        <Alert>
          <AlertDescription>
            This activity is closed. {view.results.length === 0 ? "You did not submit an answer." : "Your results are below."}
          </AlertDescription>
        </Alert>
      )}

      {view.zeroedAttempts.length > 0 && (
        <Alert>
          <AlertDescription>
            {view.zeroedAttempts.map((n) => `Attempt ${n}`).join(" and ")} was scored zero because you left the activity during it.
          </AlertDescription>
        </Alert>
      )}

      {view.results.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your results</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {view.results.map((r) => (
                <li key={r.attemptNumber} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span>Attempt {r.attemptNumber}</span>
                  <span className="font-semibold tabular-nums">
                    {r.score} / {r.maxScore} points ({r.percentage}%)
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
