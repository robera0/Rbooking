// Making a new account with a password, for the website's sign-up and the app's.
import mongoose from "mongoose";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import UserService from "./user.service.js";
import { hashPasswords } from "./password.js";

async function freeUsername(base) {
  let username = base;
  let count = 0;
  while (await ProfileModel.findOne({ username })) {
    count++;
    username = `${base}${count}`;
  }
  return username;
}

/** A buyer: the user and their profile. The email must be free already. */
export async function createBuyerAccount({ fullname, email, password }) {
  const newUser = await UserService.create({ email, password: await hashPasswords(password), role: "user" });
  try {
    const username = await freeUsername(fullname.replace(/\s+/g, "").toLowerCase());
    await ProfileModel.create({ userId: newUser._id, username, fullName: fullname });
  } catch (error) {
    // Do not leave an account with no profile: it would block this email
    // from ever signing up again.
    await UserModel.deleteOne({ _id: newUser._id });
    throw error;
  }
  return newUser;
}

/** An organizer as the website makes one, without a payment account yet. */
export async function createOrganizerAccount({ email, password, ...details }) {
  const hashed = await hashPasswords(password);
  let user;
  await mongoose.connection.transaction(async (session) => {
    [user] = await UserModel.create([{ email, password: hashed, role: "admin" }], { session });
    await AdminProfile.create([{ ...details, userId: user._id, email, paymentMethods: [] }], { session });
  });
  return user;
}
