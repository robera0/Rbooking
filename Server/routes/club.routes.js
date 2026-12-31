import express from "express";
import catchAsync from "../errors/catchAsync.js";
import { authenticateTokenMiddleware } from "../middlewares/authenticateToken.js";
import { requireRole } from "../middlewares/requireRole.js";
import fs from "node:fs";
import { singleImage } from "../utils/imageUpload.js";
import { imageUploader } from "../liberary/index.js";
import * as booking from "../service/clubBooking.service.js";
import * as catalog from "../service/clubCatalog.service.js";

const ClubRouter = express.Router();
const send = (work, status = 200) => catchAsync(async (req, res) => res.status(status).json({ success: true, data: await work(req) }));

ClubRouter.get("/clubs", send(() => catalog.listClubs()));
ClubRouter.get("/clubs/:clubId", send((req) => catalog.clubDetail(req.params.clubId, req.query.night)));

const buyer = [authenticateTokenMiddleware];
ClubRouter.post("/clubs/:clubId/reservations", buyer, send((req) => booking.reserveTable(req.user.id, req.params.clubId, req.body), 201));
ClubRouter.get("/club-reservations", buyer, send((req) => catalog.myReservations(req.user.id)));
ClubRouter.post("/club-reservations/:id/verify", buyer, send((req) => booking.payReservation(req.user.id, req.params.id, req.body)));
ClubRouter.post("/club-reservations/:id/cancel", buyer, send((req) => booking.cancelHold(req.user.id, req.params.id)));

const uploadCover = async (file) => {
  try {
    const [url] = await imageUploader.uploadMultipleImage([file.path], "clubs");
    return url;
  } finally {
    fs.unlink(file.path, () => {});
  }
};

const owner = [authenticateTokenMiddleware, requireRole("club_owner")];
ClubRouter.get("/club-owner/club", owner, send((req) => catalog.ownedClub(req.user.id)));
ClubRouter.patch(
  "/club-owner/club",
  owner,
  singleImage("coverPage"),
  send(async (req) => catalog.updateClub(req.user.id, req.body, req.file && (await uploadCover(req.file)))),
);
ClubRouter.get("/club-owner/tables", owner, send((req) => catalog.ownerTables(req.user.id)));
ClubRouter.post("/club-owner/tables", owner, send((req) => catalog.addTable(req.user.id, req.body), 201));
ClubRouter.patch("/club-owner/tables/:id", owner, send((req) => catalog.updateTable(req.user.id, req.params.id, req.body)));
ClubRouter.delete("/club-owner/tables/:id", owner, send((req) => catalog.removeTable(req.user.id, req.params.id)));
ClubRouter.get("/club-owner/reservations", owner, send((req) => catalog.clubReservations(req.user.id, req.query.night)));
ClubRouter.post("/club-owner/reservations/:id/cancel", owner, send((req) => catalog.ownerCancel(req.user.id, req.params.id)));
ClubRouter.post("/club-owner/reservations/:id/confirm", owner, send((req) => catalog.ownerConfirm(req, req.params.id)));
ClubRouter.post("/club-owner/check-in", owner, send(async (req) => booking.checkInGuest(await catalog.ownedClub(req.user.id), req.body?.code)));

export default ClubRouter;
