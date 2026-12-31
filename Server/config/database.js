import mongoose from "mongoose";
import dotenv from "dotenv";
import { connectWithRetry } from "../utils/connectWithRetry.js";

dotenv.config();
const MONGO_URL = process.env.NEW_MONGO || process.env.LOCAL_MONGO;

// The address holds the database password, so it is never printed.
const OPTIONS = {
  serverSelectionTimeoutMS: 10_000,
  socketTimeoutMS: 45_000,
  maxPoolSize: 20,
};

const connectDB = async () => {
  await connectWithRetry(() => mongoose.connect(`${MONGO_URL}`, OPTIONS));
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
};

export default connectDB;
