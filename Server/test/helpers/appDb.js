// A throwaway database for the app tests, emptied before each test.
import mongoose from "mongoose";
import { startTestReplicaSet } from "./testReplicaSet.js";

export async function startAppDb() {
  const mongo = await startTestReplicaSet();
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  const { PlatformSetting } = await import("../../models/platformSetting.model.js");
  const { forgetLimits } = await import("../../service/platformLimits.service.js");

  return {
    stop: mongo.stop,
    reset: async ({ loginAttempts = 500 } = {}) => {
      await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
      await PlatformSetting.create({ key: "platform", limits: { loginAttempts } });
      forgetLimits();
    },
  };
}
