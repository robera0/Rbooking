import express from "express";
import { doorSale, login, logout, me, progress, scan } from "../controllers/usher.controller.js";
import { authenticateUsher } from "../middlewares/authenticateUsher.js";
import { usherLoginLimiter } from "../middlewares/usherLoginLimiter.js";

const usherRouter = express.Router();

usherRouter.post("/login", usherLoginLimiter, login);

usherRouter.use(authenticateUsher);
usherRouter.get("/me", me);
usherRouter.post("/logout", logout);
usherRouter.get("/events/:eventId/progress", progress);
usherRouter.post("/events/:eventId/scan", scan);
usherRouter.post("/events/:eventId/door-sale", doorSale);

export default usherRouter;
