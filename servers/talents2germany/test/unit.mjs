import assert from "node:assert/strict";
import {
  extractFlight,
  extractObjectAfterKey,
  parseCandidate,
  isLoggedIn,
  toProfile,
} from "../dist/domain/parse.js";

const candidate = {
  candidate_id: "02bfa65f-test",
  name: "Test User",
  email: "test@example.com",
  phone_number: "+216 00000000",
  education: [{ school_name: "EPI", degree_name: "Ingenieur" }],
  experiences: [{ company: "X" }],
  certificates: [],
  achievements: [],
  projects: [],
  files: [],
  candidateFiles: [],
};
const flightChunk = JSON.stringify(`0:{"candidateData":${JSON.stringify({ candidate })}}`);
const html = `<html><script>self.__next_f.push([1,${flightChunk}])</script></html>`;

assert.ok(extractFlight(html).includes("candidateData"));
assert.deepEqual(extractObjectAfterKey(extractFlight(html), "candidateData"), { candidate });
assert.deepEqual(parseCandidate(html), candidate);
assert.equal(isLoggedIn(html), true);
assert.equal(isLoggedIn("<html>no data</html>"), false);
assert.equal(parseCandidate("<html>no data</html>"), null);

const profile = toProfile(candidate);
assert.equal(profile.ok, true);
assert.equal(profile.identity.name, "Test User");
assert.equal(profile.education.length, 1);
assert.equal(profile.projects.length, 0);

console.log("unit tests passed");