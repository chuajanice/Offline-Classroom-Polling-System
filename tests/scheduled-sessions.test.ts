import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { prisma } from "../src/lib/prisma";
import { schoolDateKey, schoolSessionWindow } from "../src/lib/schedule-dates";
import { createActivity, permanentlyDeleteActivity, publishActivity } from "../src/services/activity.service";
import { createClassroom } from "../src/services/classroom.service";
import { cancelScheduledSession, getSchedule, scheduleSession, syncScheduledSessions } from "../src/services/schedule.service";
import { getSessionParticipant, listSessionHistory } from "../src/services/history.service";
import { generateQuestionPaper } from "../src/services/question-paper.service";
import { generateActivityReport } from "../src/services/report.service";
import { getActivityResults } from "../src/services/results.service";
import { closeIfDeadlinePassed } from "../src/services/lifecycle";
import { archiveActivity, closeActivity, openActivity, restoreActivity } from "../src/services/session.service";
import { getStudentActivity, joinActivity, saveAttemptDraft, startAttempt, submitAnswers } from "../src/services/student.service";
import { removeFixtures } from "./helpers/fixtures";

const PREFIX = "scheduled-sessions-";
const BEFORE = new Date("2030-05-01T00:00:00Z");
const START = new Date("2030-05-01T23:00:00Z");
const END = new Date("2030-05-02T05:00:00Z");
let instructorId: number;
let classroomId: number;
let otherInstructorId: number;

before(async () => {
  await removeFixtures(PREFIX);
  const [instructor, other] = await Promise.all(["owner", "other"].map((name) =>
    prisma.instructor.create({ data: { fullName: name, email: `${PREFIX}${name}@example.test`, passwordHash: "test" } }),
  ));
  instructorId = instructor.id;
  otherInstructorId = other.id;
  classroomId = (await createClassroom(instructorId, { classroomName: "Schedule tests", description: null })).id;
});

after(async () => {
  await removeFixtures(PREFIX);
  await prisma.$disconnect();
});

async function makeTemplate(title: string, capacity = 1, durationMinutes: number | null = null) {
  return createActivity(instructorId, {
    classroomId,
    title,
    instructions: null,
    maxAttempts: 1,
    durationMinutes,
    studentCapacity: capacity,
    sessionStartMinute: 7 * 60,
    sessionEndMinute: 13 * 60,
    questions: [{
      questionText: "What comes after one?", points: 1, choices: [
        { choiceText: "Two", isCorrect: true },
        { choiceText: "Three", isCorrect: false },
      ],
    }],
  });
}

it("calculates overnight availability in Manila time", () => {
  const { opensAt, closesAt } = schoolSessionWindow("2030-05-02", 23 * 60, 60);
  assert.equal(schoolDateKey(opensAt), "2030-05-02");
  assert.equal(schoolDateKey(closesAt), "2030-05-03");
  assert.equal(closesAt.getTime() - opensAt.getTime(), 2 * 60 * 60 * 1000);
});

it("requires publication and ownership, rejects expired placement, and allows upcoming cancellation", async () => {
  const template = await makeTemplate("Calendar authorization");
  await assert.rejects(scheduleSession(instructorId, template.id, "2030-05-02", BEFORE), { code: "NOT_FOUND" });
  await publishActivity(instructorId, template.id, BEFORE);
  await assert.rejects(scheduleSession(otherInstructorId, template.id, "2030-05-02", BEFORE), { code: "NOT_FOUND" });
  await assert.rejects(scheduleSession(instructorId, template.id, "2030-04-30", BEFORE), { code: "PAST_SESSION" });
  const first = await scheduleSession(instructorId, template.id, "2030-05-02", BEFORE);
  await assert.rejects(cancelScheduledSession(otherInstructorId, first.id, BEFORE), { code: "SESSION_UNAVAILABLE" });
  await cancelScheduledSession(instructorId, first.id, BEFORE);
  assert.equal(await prisma.activity.findUnique({ where: { id: first.id } }), null);
});

it("opens and closes separate sessions, enforcing capacity atomically and isolating submissions", async () => {
  const template = await makeTemplate("Repeat availability");
  await publishActivity(instructorId, template.id, BEFORE);
  const first = await scheduleSession(instructorId, template.id, "2030-05-02", BEFORE);
  const second = await scheduleSession(instructorId, template.id, "2030-05-03", BEFORE);

  await assert.rejects(openActivity(instructorId, first.id, BEFORE), { code: "CALENDAR_SESSION" });
  await syncScheduledSessions(new Date(START.getTime() - 1000), instructorId);
  const before = await prisma.activity.findUniqueOrThrow({ where: first });
  assert.equal(before.status, "DRAFT");
  assert.equal(before.sessionCode, null);
  assert.equal(before.scheduledOpensAt?.toISOString(), START.toISOString());
  assert.equal(before.scheduledClosesAt?.toISOString(), END.toISOString());

  await Promise.all([syncScheduledSessions(START, instructorId), syncScheduledSessions(START, instructorId)]);
  const opened = await prisma.activity.findUniqueOrThrow({ where: first });
  assert.equal(opened.status, "OPEN");
  assert.equal(opened.durationMinutes, null);
  const entrants = await Promise.allSettled([
    joinActivity({ sessionCode: opened.sessionCode!, studentId: "SCH-100", fullName: "First Student" }, START),
    joinActivity({ sessionCode: opened.sessionCode!, studentId: "SCH-200", fullName: "Second Student" }, START),
  ]);
  const accepted = entrants.find((entry) => entry.status === "fulfilled");
  const rejected = entrants.find((entry) => entry.status === "rejected");
  assert.equal(entrants.filter((entry) => entry.status === "fulfilled").length, 1);
  assert.equal(rejected?.reason.code, "SESSION_FULL");
  assert.ok(accepted);
  const participant = await prisma.participant.findUniqueOrThrow({ where: { id: accepted.value.participantId } });
  const choice = await prisma.choice.findFirstOrThrow({ where: { question: { activityId: first.id }, isCorrect: true } });
  await startAttempt(first.id, accepted.value.token, START);
  const score = await submitAnswers(first.id, accepted.value.token, {
    answers: [{ questionId: choice.questionId, choiceId: choice.id }],
  }, START);
  assert.equal(score.score, 1);

  await syncScheduledSessions(END, instructorId);
  assert.equal((await prisma.activity.findUniqueOrThrow({ where: first })).status, "CLOSED");
  await assert.rejects(joinActivity({ sessionCode: opened.sessionCode!, studentId: "SCH-300", fullName: "Third Student" }, END), { code: "ACTIVITY_CLOSED" });

  const nextStart = new Date(START.getTime() + 86_400_000);
  const calendar = await getSchedule(instructorId, BEFORE, new Date("2030-05-04"), nextStart);
  const next = calendar.sessions.find((session) => session.id === second.id);
  assert.equal(next?.status, "OPEN");
  assert.ok(next?.sessionCode);
  assert.notEqual(next.sessionCode, opened.sessionCode);
  const nextParticipant = await joinActivity({
    sessionCode: next.sessionCode, studentId: participant.studentId!, fullName: participant.displayName,
  }, nextStart);
  assert.notEqual(nextParticipant.participantId, participant.id);
  assert.equal(await prisma.submission.count({ where: { participant: { activityId: second.id } } }), 0);
});

it("auto-submits timed calendar attempts at the earlier of the student's timer and the session close", async () => {
  const template = await makeTemplate("Timed calendar session", 2, 30);
  await publishActivity(instructorId, template.id, BEFORE);
  const { id } = await scheduleSession(instructorId, template.id, "2030-05-02", BEFORE);
  await syncScheduledSessions(START, instructorId);
  const session = await prisma.activity.findUniqueOrThrow({ where: { id } });
  assert.equal(session.durationMinutes, 30);
  const choice = await prisma.choice.findFirstOrThrow({ where: { question: { activityId: id }, isCorrect: true } });
  const draft = { attemptNumber: 1 as const, answers: [{ questionId: choice.questionId, choiceId: choice.id }] };

  const early = await joinActivity(
    { sessionCode: session.sessionCode!, studentId: "TIME-1", fullName: "Early Student" },
    START,
  );
  const earlyStart = new Date(START.getTime() + 10 * 60_000);
  const earlyDeadline = new Date(earlyStart.getTime() + 30 * 60_000);
  await startAttempt(id, early.token, earlyStart);
  await saveAttemptDraft(id, early.token, draft, earlyStart);
  const earlyView = await getStudentActivity(id, early.token, earlyStart);
  assert.equal(earlyView.attempt.deadline, earlyDeadline.toISOString());
  const earlyResult = await getStudentActivity(id, early.token, earlyDeadline);
  assert.equal(earlyResult.activity.status, "OPEN");
  assert.equal(earlyResult.results[0]?.score, 1);

  const lateStart = new Date(END.getTime() - 5 * 60_000);
  const late = await joinActivity(
    { sessionCode: session.sessionCode!, studentId: "TIME-2", fullName: "Late Student" },
    lateStart,
  );
  await startAttempt(id, late.token, lateStart);
  await saveAttemptDraft(id, late.token, draft, lateStart);
  const lateView = await getStudentActivity(id, late.token, lateStart);
  assert.equal(lateView.attempt.deadline, END.toISOString());

  // Another request can mark the session closed before the scheduler saves
  // this student's attempt. No student or results page is needed to finish it.
  assert.equal(await closeIfDeadlinePassed(id, END), true);
  await syncScheduledSessions(END, instructorId);
  const saved = await prisma.submission.findUniqueOrThrow({
    where: { participantId_attemptNumber: { participantId: late.participantId, attemptNumber: 1 } },
    include: { answers: true },
  });
  assert.equal(saved.submittedAt.toISOString(), END.toISOString());
  assert.equal(Number(saved.score), 1);
  assert.equal(saved.answers.length, 1);

  await syncScheduledSessions(END, instructorId);
  assert.equal(await prisma.submission.count({ where: { participant: { activityId: id } } }), 2);
});

it("keeps separate closed-session records, answers and PDFs through archive and restore", async () => {
  const template = await makeTemplate("Session history test", 2, 60);
  await publishActivity(instructorId, template.id, BEFORE);
  const manual = await scheduleSession(instructorId, template.id, "2030-05-02", BEFORE);
  const automatic = await scheduleSession(instructorId, template.id, "2030-05-03", BEFORE);
  assert.deepEqual(await listSessionHistory(instructorId, { archived: false, activityId: template.id }, BEFORE), []);

  async function saveAnswers(id: number, now: Date, correct: boolean) {
    await syncScheduledSessions(now, instructorId);
    const session = await prisma.activity.findUniqueOrThrow({ where: { id } });
    const student = await joinActivity({
      sessionCode: session.sessionCode!, studentId: "HISTORY-01", fullName: "History Student",
    }, now);
    const choice = await prisma.choice.findFirstOrThrow({
      where: { question: { activityId: id }, isCorrect: correct },
    });
    await startAttempt(id, student.token, now);
    await saveAttemptDraft(id, student.token, {
      attemptNumber: 1, answers: [{ questionId: choice.questionId, choiceId: choice.id }],
    }, now);
    return student;
  }

  const firstStudent = await saveAnswers(manual.id, START, true);
  const manualEnd = new Date(START.getTime() + 60_000);
  const closed = await closeActivity(instructorId, manual.id, manualEnd);
  assert.equal(closed.closedAt, manualEnd.toISOString());
  assert.equal((await getStudentActivity(manual.id, firstStudent.token, manualEnd)).results[0]?.score, 1);
  const manualRecord = await getSessionParticipant(instructorId, manual.id, firstStudent.participantId);
  assert.equal(manualRecord.submissions.length, 1);
  assert.equal(manualRecord.submissions[0].answers[0].choice.choiceText, "Two");
  assert.equal(manualRecord.submissions[0].submittedAt.toISOString(), manualEnd.toISOString());

  const nextEnd = new Date(END.getTime() + 86_400_000);
  const late = new Date(nextEnd.getTime() - 120_000);
  const secondStudent = await saveAnswers(automatic.id, late, false);
  const history = await listSessionHistory(instructorId, { archived: false, activityId: template.id }, nextEnd);
  assert.deepEqual(history.map((session) => session.id), [automatic.id, manual.id]);
  assert.deepEqual(history.map((session) => session.closedAt?.toISOString()), [nextEnd.toISOString(), manualEnd.toISOString()]);
  assert.notEqual(history[0].sessionCode, history[1].sessionCode);
  assert.notEqual(firstStudent.participantId, secondStudent.participantId);
  await assert.rejects(getSessionParticipant(instructorId, automatic.id, firstStudent.participantId), { status: 404 });
  await assert.rejects(getSessionParticipant(otherInstructorId, manual.id, firstStudent.participantId), { status: 404 });
  assert.deepEqual(await listSessionHistory(otherInstructorId, { archived: false, activityId: template.id }, nextEnd), []);
  assert.equal((await getActivityResults(instructorId, automatic.id, nextEnd)).participants[0].currentResult?.score, 0);

  await assert.rejects(permanentlyDeleteActivity(instructorId, manual.id), { code: "ACTIVITY_NOT_ARCHIVED" });
  await archiveActivity(instructorId, manual.id, nextEnd);
  const archived = await listSessionHistory(instructorId, { archived: true, activityId: template.id }, nextEnd);
  assert.deepEqual(archived.map((session) => session.id), [manual.id]);
  assert.equal((await getActivityResults(instructorId, manual.id, nextEnd)).participants[0].currentResult?.score, 1);
  const [resultsPdf, questionsPdf] = await Promise.all([
    generateActivityReport(instructorId, manual.id, nextEnd),
    generateQuestionPaper(instructorId, manual.id, nextEnd),
  ]);
  assert.equal(resultsPdf.submissionCount, 1);
  for (const pdf of [resultsPdf, questionsPdf]) assert.equal(Buffer.from(pdf.bytes.subarray(0, 4)).toString(), "%PDF");

  const restored = await restoreActivity(instructorId, manual.id);
  assert.equal(restored.status, "CLOSED");
  assert.equal(restored.closedAt, manualEnd.toISOString());
  await archiveActivity(instructorId, manual.id, nextEnd);
  await assert.rejects(permanentlyDeleteActivity(otherInstructorId, manual.id), { status: 404 });
  await permanentlyDeleteActivity(instructorId, manual.id);
  assert.deepEqual(await listSessionHistory(instructorId, { archived: true, activityId: template.id }, nextEnd), []);
  const remaining = await listSessionHistory(instructorId, { archived: false, activityId: template.id }, nextEnd);
  assert.deepEqual(remaining.map((session) => session.id), [automatic.id]);
  assert.equal(await prisma.participant.count({ where: { activityId: automatic.id } }), 1);
  assert.equal((await getSessionParticipant(instructorId, automatic.id, secondStudent.participantId))
    .submissions[0].answers[0].choice.choiceText, "Three");
});

it("runs multiple sections and different activities in the same time slot", async () => {
  const firstTemplate = await makeTemplate("Shared activity");
  const otherTemplate = await makeTemplate("Different activity");
  await publishActivity(instructorId, firstTemplate.id, BEFORE);
  await publishActivity(instructorId, otherTemplate.id, BEFORE);

  const date = "2030-05-02";
  const [sectionA, sectionB] = await Promise.all([
    scheduleSession(instructorId, firstTemplate.id, date, BEFORE, "Section A"),
    scheduleSession(instructorId, firstTemplate.id, date, BEFORE, "Section B"),
  ]);
  await syncScheduledSessions(START, instructorId);
  const later = new Date(START.getTime() + 60_000);
  const different = await scheduleSession(instructorId, otherTemplate.id, date, later, "Section C");
  const slots = [sectionA, sectionB, different];
  const calendar = await getSchedule(instructorId, BEFORE, END, later);
  const parallel = calendar.sessions.filter((session) => slots.some(({ id }) => id === session.id));
  assert.equal(parallel.length, 3);
  assert.deepEqual(new Set(parallel.map((session) => session.sectionLabel)), new Set(["Section A", "Section B", "Section C"]));
  assert.ok(parallel.every((session) =>
    session.status === "OPEN" && session.opensAt === START.toISOString() && session.closesAt === END.toISOString(),
  ));
  assert.equal(new Set(parallel.map((session) => session.sessionCode)).size, 3);

  const enrolled = await Promise.all(parallel.map((session) => joinActivity({
    sessionCode: session.sessionCode!, studentId: "PARALLEL-01", fullName: "Parallel Student",
  }, later)));
  assert.equal(new Set(enrolled.map((student) => student.participantId)).size, 3);
  const first = parallel.find((session) => session.id === sectionA.id)!;
  await assert.rejects(joinActivity({
    sessionCode: first.sessionCode!, studentId: "PARALLEL-02", fullName: "Another Student",
  }, later), { code: "SESSION_FULL" });

  await closeActivity(instructorId, sectionA.id, later);
  const active = await getSchedule(instructorId, BEFORE, END, later);
  assert.equal(active.sessions.find((session) => session.id === sectionB.id)?.status, "OPEN");
  assert.equal(active.sessions.find((session) => session.id === different.id)?.status, "OPEN");
  const history = await listSessionHistory(instructorId, { archived: false, query: "Section A" }, later);
  assert.ok(history.some((session) => session.id === sectionA.id && session.sectionLabel === "Section A"));
  await assert.rejects(scheduleSession(instructorId, firstTemplate.id, date, END), { code: "PAST_SESSION" });
});
