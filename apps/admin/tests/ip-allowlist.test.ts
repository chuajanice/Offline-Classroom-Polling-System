import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedAddress, normalizeRemoteAddress, parseAllowlist } from "../server/ip-allowlist.mjs";

test("loopback is always allowed, even with an empty list", () => {
  const rules = parseAllowlist("");
  assert.equal(isAllowedAddress("127.0.0.1", rules), true);
  assert.equal(isAllowedAddress("::1", rules), true);
  assert.equal(isAllowedAddress("::ffff:127.0.0.1", rules), true);
});

test("a single listed address is allowed and its neighbours are not", () => {
  const rules = parseAllowlist("192.168.1.50");
  assert.equal(isAllowedAddress("192.168.1.50", rules), true);
  assert.equal(isAllowedAddress("192.168.1.51", rules), false);
});

test("a CIDR range admits its hosts and nothing outside it", () => {
  const rules = parseAllowlist("192.168.1.0/24");
  assert.equal(isAllowedAddress("192.168.1.1", rules), true);
  assert.equal(isAllowedAddress("192.168.1.254", rules), true);
  assert.equal(isAllowedAddress("192.168.2.1", rules), false);
  assert.equal(isAllowedAddress("10.0.0.5", rules), false);
});

test("IPv4-mapped IPv6 addresses are matched as IPv4", () => {
  const rules = parseAllowlist("192.168.1.0/24");
  assert.equal(normalizeRemoteAddress("::ffff:192.168.1.7"), "192.168.1.7");
  assert.equal(isAllowedAddress("::ffff:192.168.1.7", rules), true);
  assert.equal(isAllowedAddress("::ffff:203.0.113.9", rules), false);
});

test("/0 allows everything; malformed entries fail loudly at startup", () => {
  assert.equal(isAllowedAddress("203.0.113.9", parseAllowlist("0.0.0.0/0")), true);
  assert.throws(() => parseAllowlist("192.168.1"), /invalid IPv4/);
  assert.throws(() => parseAllowlist("192.168.1.0/33"), /invalid prefix/);
  assert.throws(() => parseAllowlist("999.1.1.1"), /invalid IPv4/);
});

test("garbage or missing client addresses are refused", () => {
  const rules = parseAllowlist("192.168.1.0/24");
  assert.equal(isAllowedAddress(undefined, rules), false);
  assert.equal(isAllowedAddress("not-an-ip", rules), false);
});
