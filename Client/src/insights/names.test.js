import test from "node:test";
import assert from "node:assert/strict";
import * as client from "./names.js";
import * as server from "../../../Server/utils/insightNames.js";

test("the browser's lists are the same as the server's", () => {
  const lists = ["STEPS", "PASSIVE_STEPS", "CHANNELS", "SURFACES", "DEVICE_TYPES", "VITALS", "ISSUE_KINDS", "CONNECTIONS", "PAGES"];
  for (const list of lists) assert.deepEqual(client[list], server[list], list);
});
