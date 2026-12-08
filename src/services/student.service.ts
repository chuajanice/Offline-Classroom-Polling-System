// Student-side business logic (Phase 4). Students have no accounts: they join
// with a name and a session code, and are then identified only by the random
// participant token in their browser's cookie (stored hashed).
//
// Rules enforced here, on the server:
//  - answers are accepted only before the deadline; expiry submits the last saved draft
//  - the activity row is locked during join and submit, so nothing can slip in after closing
//    and two submissions for one attempt cannot both succeed
//  - a token authenticates only the activity it was issued for
//  - scores are computed here from the stored answer key; the browser never supplies points
//  - the student view never contains correct-answer information
import { prisma } from "@/lib/prisma";
import { AppError, isUniqueViolation } from "@/lib/errors";
import { hashSessionToken, generateSessionToken } from "@/lib/security";
import { checkDisplayName } from "@/lib/student-name";
import { checkStudentId } from "@/lib/student-id";
import { isWellFormedSessionCode, normalizeSessionCode } from "@/lib/session-code";
import { submissionInputSchema, type AttemptDraftInput, type JoinInput, type SubmissionInput } from "@/lib/builder-validation";
import { Prisma } from "@/generated/prisma/client";
import { closeIfDeadlinePassed, lockActivity } from "./lifecycle";
import { attemptDeadline, planAttempt, scoreAnswers } from "@/lib/attempt-rules";
import { decideExit, type ExitEvent, type ExitOutcome } from "@/lib/exit-rules";

const INVALID_CODE_MESSAGE = "We could not find an activity with that session code. Check the code and try again.";
const CLOSED_MESSAGE = "This activity is no longer accepting participants.";
const UNAUTHENTICATED = () =>
  new AppError(401, "UNAUTHENTICATED", "Join the activity with your session code first.");

export type JoinResult = { activityId: number; participantId: number; token: string };

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Student join: validates the name and code, creates the participant, and returns a fresh token. */
export async function joinActivity(input: JoinInput, now: Date = new Date()): Promise<JoinResult> {
  const name = checkDisplayName(input.fullName);
  if (!name.ok) {
    throw new AppError(400, "VALIDATION_ERROR", "Please correct the highlighted field.", {
      fields: { fullName: name.message },
    });
  }

  const id = checkStudentId(input.studentId ?? "");
  if (!id.ok) {
    throw new AppError(400, "VALIDATION_ERROR", "Please correct the highlighted field.", {
      fields: { studentId: id.message },
    });
  }

  const code = normalizeSessionCode(input.sessionCode);
  if (!isWellFormedSessionCode(code)) {
    throw new AppError(404, "INVALID_CODE", INVALID_CODE_MESSAGE);
  }
  const activity = await prisma.activity.findUnique({ where: { sessionCode: code }, select: { id: true } });
  if (!activity) throw new AppError(404, "INVALID_CODE", INVALID_CODE_MESSAGE);

  await closeIfDeadlinePassed(activity.id, now);

  const token = generateSessionToken();
  try {
    return await prisma.$transaction(async (tx) => {
      await lockActivity(tx, activity.id);
      const current = await tx.activity.findUniqueOrThrow({
        where: { id: activity.id },
        select: { status: true, archivedAt: true, scheduledClosesAt: true, studentCapacity: true },
      });
      if (current.status !== "OPEN" || current.archivedAt) {
        throw new AppError(409, "ACTIVITY_CLOSED", CLOSED_MESSAGE);
      }
      if (current.scheduledClosesAt && now.getTime() >= current.scheduledClosesAt.getTime()) {
        throw new AppError(409, "ACTIVITY_CLOSED", CLOSED_MESSAGE);
      }

      // The student ID is the identity: the same normalized ID can join an activity only once,
      // whatever spelling of the name is used.
      const sameId = await tx.participant.findFirst({
        where: { activityId: activity.id, normalizedStudentId: id.normalizedStudentId },
        select: { id: true, accessReleasedAt: true },
      });
      if (sameId) {
        // Only an instructor-released participant may reclaim. The new token replaces the
        // hash, so the old token stops working. History is kept.
        if (sameId.accessReleasedAt === null) throw studentIdTaken();
        await tx.participant.update({
          where: { id: sameId.id },
          data: { sessionTokenHash: hashSessionToken(token), accessReleasedAt: null },
        });
        return { activityId: activity.id, participantId: sameId.id, token };
      }

      // Historical participants have no ID. A released one with the same name may be
      // reclaimed, and the ID just entered is recorded on it. Nothing is fabricated.
      const legacy = await tx.participant.findFirst({
        where: { activityId: activity.id, normalizedName: name.normalizedName, normalizedStudentId: null },
        select: { id: true, accessReleasedAt: true },
      });
      if (legacy) {
        if (legacy.accessReleasedAt === null) throw nameTaken();
        await tx.participant.update({
          where: { id: legacy.id },
          data: {
            sessionTokenHash: hashSessionToken(token),
            accessReleasedAt: null,
            studentId: id.studentId,
            normalizedStudentId: id.normalizedStudentId,
          },
        });
        return { activityId: activity.id, participantId: legacy.id, token };
      }

      if (current.studentCapacity !== null) {
        const admitted = await tx.participant.count({ where: { activityId: activity.id } });
        if (admitted >= current.studentCapacity) {
          throw new AppError(409, "SESSION_FULL", "This session has reached its student limit.");
        }
      }

      const participant = await tx.participant.create({
        data: {
          activityId: activity.id,
          displayName: name.displayName,
          normalizedName: name.normalizedName,
          studentId: id.studentId,
          normalizedStudentId: id.normalizedStudentId,
          sessionTokenHash: hashSessionToken(token),
        },
        select: { id: true },
      });
      return { activityId: activity.id, participantId: participant.id, token };
    });
  } catch (error) {
    // Concurrent duplicates are serialised by the row lock above; the unique indexes are the
    // final guard. Say which rule was broken.
    if (isUniqueViolation(error)) {
      throw isStudentIdViolation(error) ? studentIdTaken() : nameTaken();
    }
    throw error;
  }
}

const studentIdTaken = () =>
  new AppError(
    409,
    "STUDENT_ID_TAKEN",
    "This student ID has already joined this activity. If that was you, ask your instructor to restore your access.",
  );

function isStudentIdViolation(error: unknown): boolean {
  const e = error as { meta?: { target?: unknown }; message?: unknown };
  const target = JSON.stringify(e.meta?.target ?? "");
  const message = typeof e.message === "string" ? e.message : "";
  return /normalized_student_id/.test(target) || /normalized_student_id/.test(message);
}

const nameTaken = () =>
  new AppError(
    409,
    "NAME_TAKEN",
    "This name has already joined this activity. If that was you, ask your instructor to restore your access.",
  );

/**
 * Confirms that `token` belongs to a participant of THIS activity. Any other
 * outcome (missing, wrong, or another activity's token) gets the same 401,
 * so the response reveals nothing about which tokens exist.
 */
export async function authenticateParticipant(activityId: number, token: string | undefined) {
  if (!token) throw UNAUTHENTICATED();
  const participant = await prisma.participant.findUnique({
    where: { sessionTokenHash: hashSessionToken(token) },
    select: { id: true, activityId: true, displayName: true },
  });
  if (!participant || participant.activityId !== activityId) throw UNAUTHENTICATED();
  return participant;
}

// ---- submission ------------------------------------------------------------

export type ResultDto = {
  attemptNumber: number;
  score: number;
  maxScore: number;
  percentage: number;
  submittedAt: string;
};

const percentOf = (score: number, maxScore: number) =>
  maxScore === 0 ? 0 : Math.round((score / maxScore) * 10000) / 100;

/**
 * Accepts one attempt. Inside one locked transaction it checks the activity is
 * open, the attempt is available, the time limit has not run out, and every
 * answer belongs to this activity. Then it stores the submission and its answers.
 */
export async function submitAnswers(
  activityId: number,
  token: string | undefined,
  input: SubmissionInput,
  now: Date = new Date(),
): Promise<ResultDto> {
  const participant = await authenticateParticipant(activityId, token);
  await closeIfDeadlinePassed(activityId, now);

  return prisma.$transaction(async (tx) => {
    await lockActivity(tx, activityId);

    const activity = await tx.activity.findUniqueOrThrow({
      where: { id: activityId },
      include: {
        questions: { select: { id: true, points: true, choices: { select: { id: true, isCorrect: true } } } },
      },
    });
    if (activity.status !== "OPEN" || activity.archivedAt) {
      throw new AppError(409, "ACTIVITY_CLOSED", "This activity has closed. Your answers were not saved.");
    }
    if (activity.scheduledClosesAt && now.getTime() >= activity.scheduledClosesAt.getTime()) {
      throw new AppError(409, "ACTIVITY_CLOSED", "This activity has closed. Your answers were not saved.");
    }

    const [submissions, retake] = await Promise.all([
      tx.submission.findMany({ where: { participantId: participant.id }, select: { attemptNumber: true } }),
      tx.retakeAuthorization.findUnique({ where: { participantId: participant.id }, select: { usedAt: true } }),
    ]);
    const plan = planAttempt(
      submissions.map((s) => s.attemptNumber),
      activity.maxAttempts,
      retake,
    );
    if (!plan.available || (input.attemptNumber !== undefined && input.attemptNumber !== plan.attemptNumber)) {
      throw new AppError(409, "NO_ATTEMPT_LEFT", "This attempt is no longer available.");
    }

    // The start row is normally created when the questions were first shown. If it is missing, start now.
    const start = await tx.attemptStart.upsert({
      where: { participantId_attemptNumber: { participantId: participant.id, attemptNumber: plan.attemptNumber } },
      create: { participantId: participant.id, attemptNumber: plan.attemptNumber, startedAt: wholeSecond(now) },
      update: {},
    });
    const deadline = attemptDeadline(start.startedAt, activity.durationMinutes, activity.scheduledClosesAt);
    if (deadline && now.getTime() >= deadline.getTime()) {
      throw new AppError(409, "TIME_UP", "Your time is up. Your answers were not saved.");
    }

    return writeSubmission(tx, participant.id, plan.attemptNumber, scoreAnswers(activity.questions, input.answers), now);
  });
}

async function writeSubmission(
  tx: Tx,
  participantId: number,
  attemptNumber: number,
  scored: ReturnType<typeof scoreAnswers>,
  now: Date,
): Promise<ResultDto> {
  const submission = await tx.submission.create({
    data: {
      participantId,
      attemptNumber,
      score: scored.score,
      maxScore: scored.maxScore,
      submittedAt: wholeSecond(now),
    },
    select: { id: true, submittedAt: true },
  });
  if (scored.rows.length > 0) {
    await tx.submissionAnswer.createMany({
      data: scored.rows.map((r) => ({
        submissionId: submission.id,
        questionId: r.questionId,
        selectedChoiceId: r.choiceId,
        isCorrect: r.isCorrect,
        awardedPoints: r.awardedPoints,
      })),
    });
  }
  await tx.attemptStart.update({
    where: { participantId_attemptNumber: { participantId, attemptNumber } },
    data: { draftAnswers: Prisma.DbNull },
  });
  if (attemptNumber === 2) {
    await tx.retakeAuthorization.update({
      where: { participantId },
      data: { usedAt: wholeSecond(now) },
    });
  }

  return {
    attemptNumber,
    score: scored.score,
    maxScore: scored.maxScore,
    percentage: percentOf(scored.score, scored.maxScore),
    submittedAt: submission.submittedAt.toISOString(),
  };
}

function readDraft(draftAnswers: Prisma.JsonValue): SubmissionInput["answers"] {
  const draft = submissionInputSchema.safeParse({ answers: draftAnswers });
  return draft.success ? draft.data.answers : [];
}

function scoringQuestions(tx: Tx, activityId: number) {
  return tx.question.findMany({
    where: { activityId },
    select: { id: true, points: true, choices: { select: { id: true, isCorrect: true } } },
  });
}

export async function saveAttemptDraft(
  activityId: number,
  token: string | undefined,
  input: AttemptDraftInput,
  now: Date = new Date(),
): Promise<void> {
  const participant = await authenticateParticipant(activityId, token);
  await prisma.$transaction(async (tx) => {
    await lockActivity(tx, activityId);
    const activity = await tx.activity.findUniqueOrThrow({
      where: { id: activityId },
      select: { status: true, archivedAt: true, durationMinutes: true, scheduledClosesAt: true },
    });
    const key = { participantId_attemptNumber: { participantId: participant.id, attemptNumber: input.attemptNumber } };
    const start = await tx.attemptStart.findUnique({ where: key });
    if (!start || await tx.submission.findUnique({ where: key, select: { id: true } })) {
      throw new AppError(409, "NO_ATTEMPT_LEFT", "This attempt is no longer available.");
    }
    const deadline = attemptDeadline(start.startedAt, activity.durationMinutes, activity.scheduledClosesAt);
    if (activity.status !== "OPEN" || activity.archivedAt || (deadline && now >= deadline)) {
      throw new AppError(409, "ACTIVITY_CLOSED", "This attempt is no longer accepting answers.");
    }

    scoreAnswers(await scoringQuestions(tx, activityId), input.answers);
    await tx.attemptStart.update({ where: key, data: { draftAnswers: input.answers } });
  });
}

async function finalizeExpiredAttempt(
  activityId: number,
  participantId: number,
  attemptNumber: number,
  now: Date,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await lockActivity(tx, activityId);
    const key = { participantId_attemptNumber: { participantId, attemptNumber } };
    if (await tx.submission.findUnique({ where: key, select: { id: true } })) return true;

    const activity = await tx.activity.findUniqueOrThrow({
      where: { id: activityId },
      select: { status: true, archivedAt: true, closedAt: true, durationMinutes: true, scheduledClosesAt: true },
    });
    const closedOnSchedule = activity.closedAt !== null &&
      activity.closedAt.getTime() === activity.scheduledClosesAt?.getTime();
    if (activity.archivedAt || (activity.status !== "OPEN" && !closedOnSchedule)) return false;

    const start = await tx.attemptStart.findUnique({ where: key });
    if (!start) return false;
    const deadline = attemptDeadline(start.startedAt, activity.durationMinutes, activity.scheduledClosesAt);
    if (!deadline || now < deadline) return false;

    const scored = scoreAnswers(await scoringQuestions(tx, activityId), readDraft(start.draftAnswers));
    await writeSubmission(tx, participantId, attemptNumber, scored, now);
    return true;
  });
}

/** Catches up expired attempts when results are opened while student devices are offline. */
export async function finalizeActivityTimeouts(
  activity: { id: number; durationMinutes: number | null; scheduledClosesAt: Date | null },
  now: Date,
): Promise<void> {
  const scheduledEnd = activity.scheduledClosesAt;
  const latestExpiredStart = scheduledEnd && now >= scheduledEnd
    ? scheduledEnd
    : activity.durationMinutes !== null
      ? new Date(now.getTime() - activity.durationMinutes * 60_000)
      : null;
  if (!latestExpiredStart) return;

  const attempts = await prisma.attemptStart.findMany({
    where: {
      participant: { activityId: activity.id },
      startedAt: { lte: latestExpiredStart },
      OR: [1, 2].map((attemptNumber) => ({
        attemptNumber,
        participant: { submissions: { none: { attemptNumber } } },
      })),
    },
    select: { participantId: true, attemptNumber: true },
  });
  for (const attempt of attempts) {
    await finalizeExpiredAttempt(activity.id, attempt.participantId, attempt.attemptNumber, now);
  }
}

const wholeSecond = (d: Date) => new Date(Math.floor(d.getTime() / 1000) * 1000);

// ---- student view ----------------------------------------------------------

export type StudentActivityDto = {
  activity: {
    id: number;
    title: string;
    instructions: string | null;
    status: "OPEN" | "CLOSED";
    closesAt: string | null;
    durationMinutes: number | null;
    maxAttempts: number;
  };
  participant: { displayName: string };
  attempt: {
    /** ready: answer now. timeUp: the time limit ran out. finished: nothing left to answer. closed: activity closed. */
    state: "instructions" | "ready" | "timeUp" | "finished" | "closed";
    number: number | null;
    deadline: string | null;
  };
  results: ResultDto[];
  serverNow: string;
  savedAnswers: SubmissionInput["answers"];
  /** Stage 3. "pending": the student must answer the exit warning. "stayed": NO was chosen on this attempt. */
  exitWarning: "none" | "pending" | "stayed";
  /** Attempt numbers that were automatically scored zero because the student left the activity. */
  zeroedAttempts: number[];
  /** Empty unless the attempt is ready. Never contains correct-answer information. */
  questions: Array<{
    id: number;
    questionText: string;
    points: number;
    position: number;
    choices: Array<{ id: number; choiceText: string; position: number }>;
  }>;
};

/** Fetches the student view and finalizes an expired attempt from its last saved draft. */
export async function getStudentActivity(activityId: number, token: string | undefined, now: Date = new Date()): Promise<StudentActivityDto> {
  const participant = await authenticateParticipant(activityId, token);
  await closeIfDeadlinePassed(activityId, now);

  const [row, submissions, retake, zeroed] = await Promise.all([
    prisma.activity.findUnique({
      where: { id: activityId },
      select: {
        id: true,
        title: true,
        instructions: true,
        status: true,
        scheduledClosesAt: true,
        durationMinutes: true,
        maxAttempts: true,
        questions: {
          orderBy: { position: "asc" },
          select: {
            id: true,
            questionText: true,
            points: true,
            position: true,
            choices: {
              orderBy: { position: "asc" },
              select: { id: true, choiceText: true, position: true },
            },
          },
        },
      },
    }),
    prisma.submission.findMany({
      where: { participantId: participant.id },
      orderBy: { attemptNumber: "asc" },
      select: { attemptNumber: true, score: true, maxScore: true, submittedAt: true },
    }),
    prisma.retakeAuthorization.findUnique({ where: { participantId: participant.id }, select: { usedAt: true } }),
    prisma.attemptStart.findMany({
      where: { participantId: participant.id, exitStage: 2 },
      orderBy: { attemptNumber: "asc" },
      select: { attemptNumber: true },
    }),
  ]);
  if (!row) throw UNAUTHENTICATED();

  const results: ResultDto[] = submissions.map((s) => {
    const score = Number(s.score.toString());
    const maxScore = Number(s.maxScore.toString());
    return {
      attemptNumber: s.attemptNumber,
      score,
      maxScore,
      percentage: percentOf(score, maxScore),
      submittedAt: s.submittedAt.toISOString(),
    };
  });

  const base = {
    activity: {
      id: row.id,
      title: row.title,
      instructions: row.instructions,
      status: (row.status === "OPEN" ? "OPEN" : "CLOSED") as "OPEN" | "CLOSED",
      closesAt: row.scheduledClosesAt ? row.scheduledClosesAt.toISOString() : null,
      durationMinutes: row.durationMinutes,
      maxAttempts: row.maxAttempts,
    },
    participant: { displayName: participant.displayName },
    results,
    serverNow: now.toISOString(),
    savedAnswers: [],
    exitWarning: "none" as const,
    zeroedAttempts: zeroed.map((z) => z.attemptNumber),
  };

  const plan = planAttempt(
    submissions.map((s) => s.attemptNumber),
    row.maxAttempts,
    retake,
  );
  const start = plan.available ? await prisma.attemptStart.findUnique({
    where: { participantId_attemptNumber: { participantId: participant.id, attemptNumber: plan.attemptNumber } },
  }) : null;
  const deadline = start && attemptDeadline(start.startedAt, row.durationMinutes, row.scheduledClosesAt);

  if (plan.available && deadline && now >= deadline) {
    if (await finalizeExpiredAttempt(activityId, participant.id, plan.attemptNumber, now)) {
      return getStudentActivity(activityId, token, now);
    }
  }
  if (row.status !== "OPEN") {
    return { ...base, attempt: { state: "closed", number: null, deadline: null }, questions: [] };
  }
  if (!plan.available) {
    return { ...base, attempt: { state: "finished", number: null, deadline: null }, questions: [] };
  }
  if (!start) {
    return { ...base, attempt: { state: "instructions", number: plan.attemptNumber, deadline: null }, questions: [] };
  }

  const exitWarning: "none" | "pending" | "stayed" =
    start.exitStage === 1 ? (start.exitDecision === "STAY" ? "stayed" : "pending") : "none";

  if (deadline && now.getTime() >= deadline.getTime()) {
    return { ...base, attempt: { state: "timeUp", number: plan.attemptNumber, deadline: deadline.toISOString() }, questions: [] };
  }
  return {
    ...base,
    exitWarning,
    savedAnswers: readDraft(start.draftAnswers),
    attempt: { state: "ready", number: plan.attemptNumber, deadline: deadline ? deadline.toISOString() : null },
    questions: row.questions,
  };
}

// ---- exit warning (Stage 3) -------------------------------------------------

export type ExitEventResult = { outcome: ExitOutcome; attemptNumber: number | null };

/** Records a warning or scores the attempt under the same lock as manual submissions. */
export async function recordExitEvent(
  activityId: number,
  token: string | undefined,
  event: ExitEvent,
  now: Date = new Date(),
  input: Partial<SubmissionInput> = {},
): Promise<ExitEventResult> {
  const participant = await authenticateParticipant(activityId, token);
  await closeIfDeadlinePassed(activityId, now);

  return prisma.$transaction(async (tx) => {
    await lockActivity(tx, activityId);

    const activity = await tx.activity.findUniqueOrThrow({
      where: { id: activityId },
      select: { status: true, archivedAt: true, closedAt: true, maxAttempts: true, durationMinutes: true, scheduledClosesAt: true },
    });
    const closedOnSchedule = activity.closedAt !== null &&
      activity.closedAt.getTime() === activity.scheduledClosesAt?.getTime();
    if (activity.archivedAt || (activity.status !== "OPEN" && !closedOnSchedule)) {
      return { outcome: "ignored" as const, attemptNumber: null };
    }

    const [submissions, retake] = await Promise.all([
      tx.submission.findMany({ where: { participantId: participant.id }, select: { attemptNumber: true } }),
      tx.retakeAuthorization.findUnique({ where: { participantId: participant.id }, select: { usedAt: true } }),
    ]);
    const plan = planAttempt(submissions.map((s) => s.attemptNumber), activity.maxAttempts, retake);
    if (!plan.available || (input.attemptNumber !== undefined && input.attemptNumber !== plan.attemptNumber)) {
      return { outcome: "ignored" as const, attemptNumber: null };
    }

    // Stage 9: an exit event before the attempt is started is ignored, so it cannot start the clock.
    const start = await tx.attemptStart.findUnique({
      where: { participantId_attemptNumber: { participantId: participant.id, attemptNumber: plan.attemptNumber } },
    });
    if (!start) return { outcome: "ignored" as const, attemptNumber: plan.attemptNumber };
    const deadline = attemptDeadline(start.startedAt, activity.durationMinutes, activity.scheduledClosesAt);
    if (deadline && now >= deadline) {
      const scored = scoreAnswers(await scoringQuestions(tx, activityId), readDraft(start.draftAnswers));
      await writeSubmission(tx, participant.id, plan.attemptNumber, scored, now);
      return { outcome: "saved" as const, attemptNumber: plan.attemptNumber };
    }

    const { outcome, change } = decideExit(start.exitStage, start.exitDecision, event);
    const key = { participantId_attemptNumber: { participantId: participant.id, attemptNumber: plan.attemptNumber } };

    if (change.submit) {
      const scored = scoreAnswers(
        await scoringQuestions(tx, activityId),
        input.answers ?? readDraft(start.draftAnswers),
      );
      await writeSubmission(tx, participant.id, plan.attemptNumber, scored, now);
    } else if (change.warnedNow || change.decision) {
      await tx.attemptStart.update({
        where: key,
        data: {
          ...(change.warnedNow ? { exitStage: 1, exitWarnedAt: wholeSecond(now) } : {}),
          ...(change.decision ? { exitDecision: change.decision } : {}),
        },
      });
    }

    return { outcome, attemptNumber: plan.attemptNumber };
  });
}

/**
 * Stage 9: the student pressed "Start activity". Only this starts the timer. Starting is
 * idempotent: pressing it again returns the same start time, so the clock cannot be reset.
 */
export async function startAttempt(activityId: number, token: string | undefined, now: Date = new Date()): Promise<{ started: boolean }> {
  const participant = await authenticateParticipant(activityId, token);
  await closeIfDeadlinePassed(activityId, now);

  return prisma.$transaction(async (tx) => {
    await lockActivity(tx, activityId);
    const activity = await tx.activity.findUniqueOrThrow({
      where: { id: activityId },
      select: { status: true, archivedAt: true, maxAttempts: true },
    });
    if (activity.status !== "OPEN" || activity.archivedAt !== null) {
      throw new AppError(409, "ACTIVITY_CLOSED", "This activity is closed, so it cannot be started.");
    }
    const [submissions, retake] = await Promise.all([
      tx.submission.findMany({ where: { participantId: participant.id }, select: { attemptNumber: true } }),
      tx.retakeAuthorization.findUnique({ where: { participantId: participant.id }, select: { usedAt: true } }),
    ]);
    const plan = planAttempt(submissions.map((s) => s.attemptNumber), activity.maxAttempts, retake);
    if (!plan.available) {
      throw new AppError(409, "NO_ATTEMPT_LEFT", "You have no attempts left for this activity.");
    }
    await tx.attemptStart.createMany({
      data: [{ participantId: participant.id, attemptNumber: plan.attemptNumber, startedAt: wholeSecond(now) }],
      skipDuplicates: true,
    });
    return { started: true };
  });
}

