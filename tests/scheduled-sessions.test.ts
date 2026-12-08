import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { prisma } from "../src/lib/prisma";
import { schoolDateKey, schoolSessionWindow } from "../src/lib/schedule-dates";
import { createActivity, publishActivity } from "../src/services/activity.service";
import { createClassroom } from "../src/services/classroom.service";
import { cancelScheduledSession, getSchedule, scheduleSession, syncScheduledSessions } from "../src/services/schedule.service";
import { openActivity } from "../src/services/session.service";
import { joinActivity, startAttempt, submitAnswers } from "../src/services/student.service";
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

async function makeTemplate(title: string, capacity = 1) {
  return createActivity(instructorId, {
    classroomId,
    title,
    instructions: null,
    maxAttempts: 1,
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

it("requires publication and ownership, rejects duplicate placement, and allows upcoming cancellation", async () => {
  const template = await makeTemplate("Calendar authorization");
  await assert.rejects(scheduleSession(instructorId, template.id, "2030-05-02", BEFORE), { code: "NOT_FOUND" });
  await publishActivity(instructorId, template.id, BEFORE);
  await assert.rejects(scheduleSession(otherInstructorId, template.id, "2030-05-02", BEFORE), { code: "NOT_FOUND" });
  await assert.rejects(scheduleSession(instructorId, template.id, "2030-04-30", BEFORE), { code: "PAST_SESSION" });
  const first = await scheduleSession(instructorId, template.id, "2030-05-02", BEFORE);
  await assert.rejects(scheduleSession(instructorId, template.id, "2030-05-02", BEFORE), { code: "SESSION_OVERLAP" });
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
