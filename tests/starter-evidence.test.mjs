import test from "node:test";
import assert from "node:assert/strict";
import { reviewEvidence } from "../assets/modules/training/starter-evidence.mjs";

const conclusion = "The events warrant investigation, not proof of compromise.";
test("requires a selected record and substantive attempt", () => {
  assert.deepEqual(reviewEvidence([], conclusion), {ready:false});
  assert.deepEqual(reviewEvidence(["failed"], "short"), {ready:false});
});
test("distinguishes relevant records from routine activity", () => {
  assert.deepEqual(reviewEvidence(["failed","success"], conclusion), {ready:true,failed:true,success:true,routine:false});
  assert.deepEqual(reviewEvidence(["routine"], conclusion), {ready:true,failed:false,success:false,routine:true});
});
test("does not award points or grade free text", () => {
  assert.deepEqual(reviewEvidence(["failed"], conclusion), reviewEvidence(["failed"], "A completely different interpretation."));
});
