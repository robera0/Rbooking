// Where on a page people click, move and scroll, one document a day.
// cells: "x_y" -> n, x 0..39 across the page, y = 20 px rows from the top.
import mongoose from "mongoose";

const schema = new mongoose.Schema(
  { _id: String, day: String, surface: String, device: String, page: String, kind: String, cells: mongoose.Schema.Types.Mixed, height: Number, n: Number },
  { versionKey: false },
);

schema.index({ day: 1, kind: 1 });
schema.index({ page: 1, day: 1 });

export const InsightMap = mongoose.model("InsightMap", schema);
