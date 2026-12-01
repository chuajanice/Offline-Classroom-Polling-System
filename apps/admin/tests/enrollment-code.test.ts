import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateEnrollmentCode,
  hashEnrollmentCode,
  isWellFormedEnrollmentCode,
  normalizeEnrollmentCode,
} from "../src/lib/enrollment-code";

test("codes are 10 characters in XXXXX-XXXXX form, without look-alike characters", () => {
  for (let i = 0; i < 50; i++) {
    const code = generateEnrollmentCode();
    assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  }
});

test("typed codes are normalised: case, spaces and dashes do not matter", () => {
  assert.equal(normalizeEnrollmentCode("ab cd-ef gh"), "ABCDEFGH");
  assert.equal(hashEnrollmentCode("abcde-fghjk"), hashEnrollmentCode("ABCDE FGHJK"));
});

test("only well-formed codes reach the database", () => {
  assert.equal(isWellFormedEnrollmentCode("ABCDE-FGHJK"), true);
  assert.equal(isWellFormedEnrollmentCode("ABCDE-FGHJ0"), false, "0 is a look-alike and is not used");
  assert.equal(isWellFormedEnrollmentCode("SHORT"), false);
  assert.equal(isWellFormedEnrollmentCode("ABCDE-FGHJK'; DROP"), false);
});

test("the stored value is a hash, never the code", () => {
  const code = generateEnrollmentCode();
  assert.notEqual(hashEnrollmentCode(code), code);
  assert.match(hashEnrollmentCode(code), /^[0-9a-f]{64}$/);
});
