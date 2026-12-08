import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toPositiveId } from "@/lib/builder-validation";
import { formatDateTime } from "@/lib/format";
import { orNotFound } from "@/lib/page-helpers";
import { SCHOOL_TIME_ZONE } from "@/lib/schedule-dates";
import { requireInstructor } from "@/lib/session";
import { getSessionParticipant } from "@/services/history.service";

export const metadata = { title: "Saved answers" };

export default async function SessionParticipantPage({ params }: {
  params: Promise<{ id: string; participantId: string }>;
}) {
  const instructor = await requireInstructor();
  const raw = await params;
  const activityId = toPositiveId(raw.id);
  const participantId = toPositiveId(raw.participantId);
  if (activityId === null || participantId === null) notFound();
  const participant = await orNotFound(getSessionParticipant(instructor.id, activityId, participantId));

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <Link href={`/activities/${activityId}/results`} className="text-sm text-muted-foreground hover:underline">
          ← Session record
        </Link>
        <h1 className="text-2xl font-semibold">{participant.displayName}</h1>
        <p className="text-sm text-muted-foreground">
          {participant.activity.title}{participant.studentId ? ` · ${participant.studentId}` : ""}
          {" · "}Joined {formatDateTime(participant.joinedAt.toISOString(), SCHOOL_TIME_ZONE)}
        </p>
      </header>
      {participant.submissions.length === 0 && <p className="text-sm text-muted-foreground">No submitted attempts.</p>}
      {participant.submissions.map((attempt) => {
        const answers = new Map(attempt.answers.map((answer) => [answer.questionId, answer]));
        return (
          <Card key={attempt.attemptNumber}>
            <CardHeader>
              <CardTitle>Attempt {attempt.attemptNumber}</CardTitle>
              <CardDescription>
                {Number(attempt.score)} / {Number(attempt.maxScore)} points ·
                {" "}{formatDateTime(attempt.submittedAt.toISOString(), SCHOOL_TIME_ZONE)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="divide-y">
                {participant.activity.questions.map((question) => {
                  const answer = answers.get(question.id);
                  return (
                    <li key={question.id} className="py-3 text-sm">
                      <p className="font-medium">{question.position}. {question.questionText}</p>
                      <p className="text-muted-foreground">{answer?.choice.choiceText ?? "Unanswered"}</p>
                      <p className="text-xs text-muted-foreground">
                        {answer && (answer.isCorrect ? "Correct · " : "Incorrect · ")}
                        {answer ? Number(answer.awardedPoints) : 0} / {question.points} points
                      </p>
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
