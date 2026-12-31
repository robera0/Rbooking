import redisClient, {
  REDIS_PREFIX,
  safeGet,
  safeRedis,
} from "../config/redis.js";
import { TicketModel } from "../models/ticket.model.js";
import { clearEventsCache, clearSingleEventCache } from "../config/redis.js";
import EventService from "../service/event.service.js";
import catchAsync from "../errors/catchAsync.js";
import mongoose from "mongoose";
import { Event } from "../models/events.model.js";
import { cancelEventSales } from "../service/eventCancellation.service.js";
import { resolveStatusUpdate } from "../utils/eventStatus.js";
import { normalizeDatesUpdate, postponementChanged } from "../utils/postponement.js";
import { eventPostponed } from "../service/telegramNotify.service.js";
import { validateEventDates } from "../utils/eventDates.js";
import AppError from "../errors/AppError.js";
import { adminOwnsEvent } from "../utils/adminOwnership.js";
import {
  syncEventTickets,
  TicketSyncError,
} from "../service/ticketSync.service.js";
import { parseShowAvailability } from "../utils/showAvailability.js";
import { safeParse } from "../utils/safeParse.js";
import { anySpacing, escapeRegex } from "../utils/escapeRegex.js";
import { eventHasEnded } from "../utils/eventEnded.js";
import { normalizeSpotify } from "../utils/spotify.js";
import { normalizeForm } from "../utils/registrationForm.js";
import fs from "fs";
import QRCode from "qrcode";
import jwt from "jsonwebtoken";
import { notificationModel } from "../models/notification.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { imageUploader } from "../liberary/index.js";
import { Invitation } from "../models/invitation.model.js";
import {
  createGuestInvitations,
  getInvitationDesign as getInvitationDesignService,
  saveInvitationDesign as saveInvitationDesignService,
  InvitationError,
} from "../service/invitation.service.js";
import { eventPath } from "../utils/eventLink.js";
import { getLimits } from "../service/platformLimits.service.js";
import {
  InvitationDesignError,
  validateInvitationDesignUpload,
} from "../utils/invitationDesign.js";
import "dotenv/config";
import { upload } from "../utils/eventUpload.js";
import { telegramCreateProblem, telegramSaveProblem } from "../service/telegramEventRules.service.js";
import {
  APPROVAL_NEEDED,
  APPROVAL_REQUIRED_MESSAGE,
  hasPaid,
  isOnSaleStatus,
  newlyPaid,
  requestApproval,
  tiersFrom,
  unapprovedOwner,
} from "../service/paidSaleApproval.service.js";

const URL =
  process.env.NODE_ENV === "production"
    ? process.env.CLIENT_URL
    : "http://localhost:5173";
//ADD EVENTS

export { upload };

// Removes the temporary files multer saved for a request we are refusing.
const discardUploads = (files = []) =>
  files.forEach((file) =>
    fs.unlink(file.path, (error) => {
      if (error) console.error("Failed to delete temp file:", file.path, error);
    }),
  );

// Answers with the message when the dates are not acceptable, so the page can
// show it next to the field.
const datesProblem = (dates, options) => {
  try {
    validateEventDates(dates, options);
    return null;
  } catch (error) {
    if (error instanceof AppError) return error.message;
    throw error;
  }
};

export const addEvent = catchAsync(async (req, res, next) => {
  let {
    type,
    name,
    artist,
    locale,
    policies,
    priceRanges,
    dates,
    sales,
    musicGenre,
    amenities,
    desc,
    links,
    stages,
    invitation,
    durationDays,
    category,
    familyFriendly,
    capacity,
    status,
    showAvailability,
    spotifyType,
    spotifyId,
    spotifyTitle,
    registrationForm,
  } = req.body;
  const userId = new mongoose.Types.ObjectId(req.user.id);

  const normalizedType = typeof type === "string" ? type.toLowerCase() : "";

  // The create page autosaves before an event type is chosen. Say so plainly
  // instead of letting Mongoose fail with a 500 about a missing discriminator.
  if (!normalizedType || !Event.discriminators?.[normalizedType]) {
    discardUploads(req.files);
    return res.status(400).json({
      success: false,
      code: "INVALID_TYPE",
      message: "Choose an event type first",
    });
  }

  artist = safeParse(artist || "{}");
  priceRanges = safeParse(priceRanges || "[]");
  dates = safeParse(dates || "{}");
  amenities = safeParse(amenities || "{}");
  musicGenre = safeParse(musicGenre || "[]");
  policies = safeParse(policies || "[]");
  links = safeParse(links || "{}");
  stages = safeParse(stages || "[]");
  sales = safeParse(sales || "{}");

  if (Array.isArray(category)) {
    category = category[0] || "";
  }

  if (!links.venues) {
    links.venues = {};
  }
  if (!links.venues.name) {
    discardUploads(req.files);
    return res
      .status(400)
      .json({ success: false, message: "Venue name  is required" });
  }

  const addProblem = datesProblem(dates, { requireEnd: status === "published" });
  if (addProblem) {
    discardUploads(req.files);
    return res.status(400).json({ success: false, message: addProblem });
  }

  // A paid event of an organizer awaiting approval is kept as a draft.
  const unapproved = await unapprovedOwner(req, userId);
  const heldForApproval = Boolean(
    unapproved && isOnSaleStatus(status) && Array.isArray(priceRanges) && hasPaid(tiersFrom(priceRanges)),
  );
  if (heldForApproval) status = "draft";
  // The phone app uses the mini app's event screens, so its rules hold too.
  if (req.user.telegram || req.user.app) {
    const refused = telegramCreateProblem(status);
    if (refused) {
      discardUploads(req.files);
      return res.status(400).json({ success: false, message: refused });
    }
    status = "draft";
  }
  priceRanges = (Array.isArray(priceRanges) ? priceRanges : []).map((p) =>
    p?.isFree ? { ...p, min: 0, max: 0 } : p,
  );
  familyFriendly = Boolean(familyFriendly === "true");

  let pictures = [];
  if (req.files && req.files.length > 0) {
    pictures = await imageUploader.uploadMultipleImage(
      req.files.map((file) => file.path),
      "events",
    );
    req.files.forEach((file) => {
      fs.unlink(file.path, (unlinkErr) => {
        if (unlinkErr)
          console.error("Failed to delete temp file:", file.path, unlinkErr);
      });
    });
  }

  let adminProfileId = userId;
  try {
    const adminProfile = await AdminProfile.findOne({ userId });
    if (adminProfile) {
      adminProfileId = adminProfile._id;
    }
  } catch (e) {
    console.error("Failed to find AdminProfile:", e);
  }
  const invitationEnabled = invitation === true || invitation === "true";

  const events = {
    type: normalizedType,
    status,
    adminId: adminProfileId,
    name,
    artist,
    locale: typeof locale === "string" ? locale : "",
    policies,
    priceRanges,
    dates,
    sales,
    musicGenre,
    amenities,
    pictures,
    desc,
    links,
    stages,
    durationDays,
    category,
    familyFriendly,
    invitation: { enabled: invitationEnabled },
    showAvailability: parseShowAvailability(showAvailability),
    // Invalid or missing music is stored as nulls, never a raw URL.
    ...normalizeSpotify({ spotifyType, spotifyId, spotifyTitle }),
    registrationForm: normalizeForm(safeParse(registrationForm)),
  };
  if (events.showAvailability === undefined) delete events.showAvailability;

  let newEvent;

  try {
    newEvent = await EventService.create(events);
  } catch (err) {
    return next(err);
  }

  await clearEventsCache();
  if (heldForApproval) await requestApproval(unapproved._id, newEvent._id);

  try {
    await notificationModel.findOneAndUpdate(
      { userId },
      {
        $push: {
          notifications: {
            title: `Created Event: ${name}`,
            message: `You have successfully created the event ${name}.`,
            type: "event",
          },
        },
      },
      { upsert: true, new: true },
    );
  } catch (notifErr) {
    console.error("Failed to create notification for event creation", notifErr);
  }

  res.status(200).json({
    success: true,
    event: newEvent,
    ...(heldForApproval && { code: APPROVAL_NEEDED }),

    message: "event created successfully",
  });
});

// Each pass with the QR image the gate scans.
export const invitationPasses = (invitations) =>
  Promise.all(
    invitations.map(async (invitation) => ({
      _id: invitation._id,
      ticketId: invitation.ticketId,
      guestName: invitation.guestName,
      qrCode: await QRCode.toDataURL(
        JSON.stringify({
          userTicketId: invitation._id,
          token: invitation.ticketId,
        }),
        { width: 600, margin: 2, color: { dark: "#000000", light: "#ffffff" } },
      ),
    })),
  );

export const createInvitation = catchAsync(async (req, res) => {
  const { eventId } = req.params;

  let created;
  try {
    created = await createGuestInvitations(eventId, req.user.id, req.body);
  } catch (error) {
    if (error instanceof InvitationError) {
      return res
        .status(error.status)
        .json({ success: false, message: error.message });
    }
    throw error;
  }

  const { invitations, orderId, eventName } = created;
  const results = await invitationPasses(invitations);

  await clearSingleEventCache(eventId);

  return res.status(201).json({
    success: true,
    orderId,
    eventName,
    quantity: results.length,
    invitations: results,
  });
});

export const getInvitationDesign = catchAsync(async (req, res) => {
  const { eventId } = req.params;

  try {
    const result = await getInvitationDesignService(eventId, req.user.id);
    return res.status(200).json({
      success: true,
      eventName: result.eventName,
      design: result.design,
    });
  } catch (error) {
    if (error instanceof InvitationError) {
      return res
        .status(error.status)
        .json({ success: false, code: error.code, message: error.message });
    }
    throw error;
  }
});

export const saveInvitationDesign = catchAsync(async (req, res) => {
  const { eventId } = req.params;
  const file = req.file;

  try {
    const raw =
      typeof req.body?.design === "string"
        ? safeParse(req.body.design)
        : (req.body?.design ?? req.body);

    // Check ownership before anything is uploaded.
    await getInvitationDesignService(eventId, req.user.id);

    if (file && !String(file.mimetype || "").startsWith("image/")) {
      throw new InvitationError(
        400,
        "INVALID_IMAGE",
        "Please choose an image file",
      );
    }

    validateInvitationDesignUpload(raw, Boolean(file));

    let uploadedImageUrl;
    if (file) {
      [uploadedImageUrl] = await imageUploader.uploadMultipleImage(
        [file.path],
        "invitations",
      );
    }

    const result = await saveInvitationDesignService(
      eventId,
      req.user.id,
      raw,
      { uploadedImageUrl },
    );

    await clearEventsCache();
    await clearSingleEventCache(eventId);

    return res.status(200).json({
      success: true,
      eventName: result.eventName,
      design: result.design,
    });
  } catch (error) {
    if (error instanceof InvitationError) {
      return res
        .status(error.status)
        .json({ success: false, code: error.code, message: error.message });
    }
    if (error instanceof InvitationDesignError) {
      return res
        .status(error.status)
        .json({ success: false, code: error.code, message: error.message });
    }
    throw error;
  } finally {
    if (file?.path) {
      fs.unlink(file.path, (unlinkErr) => {
        if (unlinkErr)
          console.error("Failed to delete temp file:", file.path, unlinkErr);
      });
    }
  }
});

export const createTickets = catchAsync(async (req, res, next) => {
  const { eventId } = req.params;
  const { tickets } = req.body;

  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: "Invalid event ID" });
  }

  // Same answer for a missing event and someone else's, so ids can't be probed.
  const event = await EventService.findById(eventId);
  if (
    !event ||
    event.deletedAt ||
    (req.user.role !== "super_admin" && !(await adminOwnsEvent(req.user.id, event)))
  ) {
    return res.status(404).json({ message: "Event not found" });
  }

  const unapproved = await unapprovedOwner(req, event.adminId?._id ?? event.adminId);
  if (unapproved && isOnSaleStatus(event.status) && Array.isArray(tickets)) {
    const stored = await TicketModel.find({ eventId }).lean();
    if (newlyPaid(tiersFrom(tickets), stored)) {
      await requestApproval(unapproved._id, eventId);
      return res.status(409).json({ code: APPROVAL_NEEDED, message: APPROVAL_REQUIRED_MESSAGE });
    }
  }

  try {
    // Matches existing tiers by name, so calling this after a draft was
    // autosaved (or twice) never creates duplicates, and never switches off
    // tiers it was not asked about.
    await syncEventTickets(eventId, Array.isArray(tickets) ? tickets : [], {
      deactivateMissing: false,
    });
  } catch (error) {
    if (error instanceof TicketSyncError) {
      return res
        .status(error.status)
        .json({ code: error.code, message: error.message });
    }
    throw error;
  }

  await clearEventsCache();
  await clearSingleEventCache(eventId);

  const saved = await TicketModel.find({
    eventId,
    isActive: { $ne: false },
  }).lean();
  res.status(201).json({
    success: true,
    tickets: saved,
  });
});

export const getEvents = catchAsync(async (req, res, next) => {
  const { date } = req.query;
  const [type, artist, venues, search] = ["type", "artist", "venues", "search"].map(
    (key) => (req.query[key] ? escapeRegex(req.query[key]) : ""),
  );
  const cacheKey = `${REDIS_PREFIX}event:list:${JSON.stringify(req.query)}`;
  //hit the cache
  const cachedEvents = await safeGet(cacheKey);
  if (cachedEvents) {
    return res.status(200).json({
      success: true,
      events: JSON.parse(cachedEvents),
      source: "cache",
    });
  }
  // Public listing: only show events the admin actually published. A
  // "draft" event (created but never finished/published, possibly with no
  // ticket types configured yet) was showing up here and appearing as
  // "Sold Out" instead of just not being visible at all.
  const query = { status: "published", deletedAt: null };

  if (type) {
    query.type = {
      $regex: type,
      $options: "i",
    };
  }

  if (artist) {
    query["artist.name"] = {
      $regex: artist,
      $options: "i",
    };
  }

  if (venues) {
    query["links.venues.name"] = {
      $regex: venues,
      $options: "i",
    };
  }

  if (date) {
    query["dates.start.localDate"] = date;
  }

  if (search) {
    query.$or = [
      // "doomsday" also finds "DOOMS DAY".
      { name: { $regex: anySpacing(req.query.search), $options: "i" } },
      { "artist.name": { $regex: search, $options: "i" } },
      { "artist.supporting": { $regex: search, $options: "i" } },
      // A film night is looked for by the film, which only the text names.
      ...(search.length >= 3 ? [{ desc: { $regex: search, $options: "i" } }] : []),
      { "links.venues.name": { $regex: search, $options: "i" } },
      { type: { $regex: search, $options: "i" } },
    ];
  }
  const events = await EventService.find(query).sort({
    createdAt: -1,
  });

  const eventIds = events.map((e) => e._id);
  const allTickets = await TicketModel.find({
    eventId: { $in: eventIds },
    isActive: { $ne: false },
  }).lean();
  // Group Tickets for an event
  const ticketsByEvent = allTickets.reduce((acc, ticket) => {
    const key = ticket?.eventId?.toString();
    if (!acc[key]) acc[key] = [];
    acc[key].push(ticket);
    return acc;
  }, {});

  const eventsWithTickets = events.map((event) => {
    const tickets = ticketsByEvent[event._id.toString()] || [];

    return { ...event, tickets, ticketCount: tickets.length };
  });
  await safeRedis(() =>
    redisClient.setex(cacheKey, 300, JSON.stringify(eventsWithTickets)),
  );

  res.status(200).json({
    success: true,
    events: eventsWithTickets,
  });
});
// FETCH EVENTS

export const featuredEvents = catchAsync(async (req, res, next) => {
  const limit = (await getLimits()).featuredCount;
  const cacheKey = `${REDIS_PREFIX}events:featured`;
  const cachedEvent = await safeGet(cacheKey);
  if (cachedEvent) {
    return res.status(200).json({
      success: true,
      events: JSON.parse(cachedEvent),
      source: "cache",
    });
  }
  console.log("Fetching from database...");
  // Upcoming events, soonest first. (This sorted on a field that does not
  // exist, so finished events could fill the featured places.)
  const published = await EventService.find({
    status: "published",
    deletedAt: null,
  }).sort({ "dates.start.dateTime": 1 });
  const events = published.filter((e) => !eventHasEnded(e)).slice(0, limit);

  const eventIds = events.map((e) => e._id);

  const allTickets = await TicketModel.find({
    eventId: { $in: eventIds },
    isActive: { $ne: false },
  }).lean();

  const ticketsByEvent = allTickets.reduce((acc, ticket) => {
    const key = ticket?.eventId?.toString();
    if (!acc[key]) acc[key] = [];
    acc[key].push(ticket);
    return acc;
  }, {});
  const featuredEvent = events?.map((event) => {
    const tickets = ticketsByEvent[event._id.toString()] || [];
    return {
      ...event,
      tickets: tickets,
      ticketCount: tickets.length,
    };
  });

  await safeRedis(() =>
    redisClient.setex(cacheKey, 3600, JSON.stringify(featuredEvent)),
  );
  res.status(200).json({ events: featuredEvent });
});

export const generateEventQR = catchAsync(async (req, res, next) => {
  const { eventId } = req.params;

  const event = await EventService.findById(eventId);
  if (!event) {
    return res.status(404).json({ message: "Event not found" });
  }

  // Auto-fetch the first ticket tier for this event
  const firstTicket = await TicketModel.findOne({
    eventId,
    isActive: { $ne: false },
  }).sort({ _id: 1 });
  if (!firstTicket) {
    return res.status(404).json({ message: "No tickets found for this event" });
  }

  // The same readable link the website shares.
  const url = `${URL}${eventPath(event, event.adminId?.organizationName)}/tickets/${firstTicket._id}`;
  const qrCode = await QRCode.toDataURL(url, {
    width: 600,
    margin: 2,
    color: { dark: "#000000", light: "#ffffff" },
  });

  return res.status(200).json({
    success: true,
    qrCode,
    eventName: event.name,
    url,
  });
});

// FETCH WITH RESPECT TO ITS INDEX\

export const fetchEventsId = catchAsync(async (req, res, next) => {
  const { eventId, ticketId } = req.params;

  //
  const cacheKey = `${REDIS_PREFIX}event:single:${eventId}:${ticketId}`;

  const cachedCombo = await safeGet(cacheKey);
  if (cachedCombo) {
    const decoded = JSON.parse(cachedCombo);
    return res.status(200).json({
      success: true,
      event: decoded.event,
      ticket: decoded.ticket,
      tickets: decoded.tickets,
      source: "cache",
    });
  }

  if (!ticketId || ticketId === "undefined") {
    return res.status(400).json({ message: "Ticket ID is required" });
  }

  const event = await EventService.findById(eventId);
  if (!event || event.deletedAt) {
    return res.status(404).json({ message: "Event not found" });
  }

  const ticketInfo = await TicketModel.findOne({
    _id: ticketId,
    eventId,
    isActive: { $ne: false },
  });

  // A shared link may name a ticket type that was removed since. The event is
  // still there, so it opens with the types on sale now.
  const allTickets = await TicketModel.find({
    eventId,
    isActive: { $ne: false },
  }).lean();

  const ticket = ticketInfo ?? allTickets[0] ?? null;
  const payloadToCache = { event, ticket, tickets: allTickets };
  await safeRedis(() =>
    redisClient.setex(cacheKey, 3600, JSON.stringify(payloadToCache)),
  );

  res.status(200).json({
    success: true,
    event,
    ticket,
    tickets: allTickets,
  });
});

export const getEventById = catchAsync(async (req, res, next) => {
  const { eventId } = req.params;

  const cacheKey = `${REDIS_PREFIX}event:single:${eventId}`;
  const cachedPayload = await safeGet(cacheKey);
  if (cachedPayload) {
    const parsed = JSON.parse(cachedPayload);
    // Guard against a stale cache entry from before this endpoint started
    // wrapping the response as {event, tickets} (it used to cache the bare
    // event object) - treat that shape as a miss rather than returning
    // undefined event/tickets for up to an hour after deploy.
    if (parsed && parsed.event) {
      return res
        .status(200)
        .json({ success: true, event: parsed.event, tickets: parsed.tickets });
    }
  }
  const event = await EventService.findById(eventId);
  if (!event || event.deletedAt) {
    return res.status(404).json({ success: false, message: "Event not found" });
  }
  // The real Ticket documents (with stable _id), not just the priceRanges
  // snapshot embedded on the event - the admin edit form needs the _id to
  // update a ticket tier by identity instead of by name (see updateEvent),
  // otherwise renaming a tier orphans the old document instead of
  // updating it.
  const tickets = await TicketModel.find({ eventId }).lean();
  await safeRedis(() =>
    redisClient.setex(cacheKey, 3600, JSON.stringify({ event, tickets })),
  );
  res.status(200).json({ success: true, event, tickets });
});
//update event

export const updateEvent = catchAsync(async (req, res, next) => {
  const { eventId } = req.params;

  // Only the organizer who owns the event may change it. Anyone else gets the
  // same answer as for a missing event, so ids cannot be probed.
  const ownedEvent = mongoose.isValidObjectId(eventId)
    ? await Event.findById(eventId).select("adminId deletedAt status dates").lean()
    : null;
  const mayEdit =
    ownedEvent &&
    !ownedEvent.deletedAt &&
    (req.user.role === "super_admin" ||
      (await adminOwnsEvent(req.user.id, ownedEvent)));
  if (!mayEdit) {
    discardUploads(req.files);
    return res.status(404).json({ success: false, message: "Event not found" });
  }

  // Cancelling tells buyers their tickets are dead, so it is not undone by the
  // organizer. The super admin can restore an event cancelled by mistake.
  if (ownedEvent.status === "cancelled" && req.user.role !== "super_admin") {
    discardUploads(req.files);
    return res.status(409).json({ success: false, message: "This event was cancelled. Contact Paysso to restore it." });
  }

  let {
    type,
    status,
    name,
    artist,
    locale,
    info,
    policies,
    priceRanges,
    dates,
    sales,
    musicGenre,
    amenities,
    desc,
    links,
    existingPictures,

    classifications,
    // festival fields
    stages,
    durationDays,

    // event fields
    category,
    invitation,

    // common
    familyFriendly,
    showAvailability,
    spotifyType,
    spotifyId,
    spotifyTitle,
    registrationForm,
  } = req.body;

  if (type !== undefined && typeof type !== "string") {
    discardUploads(req.files);
    return res.status(400).json({ success: false, code: "INVALID_TYPE", message: "Choose an event type first" });
  }
  const normalizedType = type?.toLowerCase();

  // Parse JSON fields
  if (artist) artist = safeParse(artist);
  if (priceRanges) priceRanges = safeParse(priceRanges);
  if (dates) dates = safeParse(dates);
  if (amenities) amenities = safeParse(amenities);
  if (musicGenre) musicGenre = safeParse(musicGenre);
  if (policies) policies = safeParse(policies);
  if (existingPictures) existingPictures = safeParse(existingPictures);
  if (links) links = safeParse(links);
  if (stages) stages = safeParse(stages);

  if (classifications) classifications = safeParse(classifications);
  if (sales) sales = safeParse(sales);
  if (existingPictures) existingPictures = safeParse(existingPictures);
  // A draft going live needs an end; older published events may stay without
  // one, but any end that is there has to be after the start. Checked before
  // anything is uploaded so a refused save costs nothing.
  const finalStatus = resolveStatusUpdate(ownedEvent.status, status) ?? ownedEvent.status;
  const publishing = finalStatus === "published" && ownedEvent.status !== "published";
  const datesToCheck =
    dates !== undefined && dates !== "" ? normalizeDatesUpdate(ownedEvent.dates, dates) : ownedEvent.dates;
  const saveProblem = datesProblem(datesToCheck, { requireEnd: publishing });
  if (saveProblem) {
    discardUploads(req.files);
    return res.status(400).json({ success: false, message: saveProblem });
  }

  if (req.user.telegram || req.user.app) {
    const refused = await telegramSaveProblem({
      userId: req.user.id,
      eventId,
      status,
      finalStatus,
      publishing,
      priceRanges,
      ...(req.user.app && { where: "the app" }),
    });
    if (refused) {
      discardUploads(req.files);
      return res.status(400).json({ success: false, message: refused });
    }
  }

  // Until Paysso approves them, an organizer made in Telegram cannot put paid
  // tickets on sale. Publishing saves a draft; an event already on sale is left
  // as it is.
  let heldForApproval = false;
  const unapproved = await unapprovedOwner(req, ownedEvent.adminId);
  if (unapproved && isOnSaleStatus(finalStatus)) {
    const stored = await TicketModel.find({ eventId }).lean();
    const after = Array.isArray(priceRanges) ? tiersFrom(priceRanges) : stored;
    const wasOnSale = isOnSaleStatus(ownedEvent.status);
    if (wasOnSale ? newlyPaid(after, stored) : hasPaid(after)) {
      await requestApproval(unapproved._id, eventId);
      if (wasOnSale) {
        discardUploads(req.files);
        return res.status(409).json({ success: false, code: APPROVAL_NEEDED, message: APPROVAL_REQUIRED_MESSAGE });
      }
      status = "draft";
      heldForApproval = true;
    }
  }

  // Handle images
  let pictures = existingPictures || [];
  if (req.files && req.files.length > 0) {
    const newPictures = await imageUploader.uploadMultipleImage(
      req.files.map((file) => file.path),
      "events",
    );
    pictures = [...pictures, ...newPictures];
    req.files.forEach((file) => {
      fs.unlink(file.path, (unlinkErr) => {
        if (unlinkErr)
          console.error("Failed to delete temp file:", file.path, unlinkErr);
      });
    });
  }

  const updateData = {
    type: normalizedType,
    status: status,
    name,
    artist,
    locale,
    info,
    policies,
    priceRanges,
    dates,
    sales,
    musicGenre,
    amenities,
    pictures,
    desc,
    links,

    stages,
    durationDays,

    category,

    familyFriendly,
    showAvailability: parseShowAvailability(showAvailability),
    "invitation.enabled":
      invitation === undefined
        ? undefined
        : invitation === true || invitation === "true",
  };

  // Older clients don't send these fields: leave their music untouched. An
  // explicit empty/invalid value clears it, so music can be removed as well.
  if (
    spotifyType !== undefined ||
    spotifyId !== undefined ||
    spotifyTitle !== undefined
  ) {
    const music = normalizeSpotify({ spotifyType, spotifyId, spotifyTitle });
    for (const field of ["spotifyType", "spotifyId", "spotifyTitle"]) {
      if ({ spotifyType, spotifyId, spotifyTitle }[field] !== undefined) {
        updateData[field] = music[field];
      }
    }
  }

  // Apps that do not send the form leave it as it is.
  if (registrationForm !== undefined) {
    updateData.registrationForm = normalizeForm(safeParse(registrationForm));
  }

  // Remove undefined
  Object.keys(updateData).forEach(
    (key) => updateData[key] === undefined && delete updateData[key],
  );

  const existingEvent = await EventService.findById(eventId);
  if (!existingEvent || existingEvent.deletedAt) {
    return res.status(404).json({ success: false, message: "Event not found" });
  }

  // Only the organizer who owns the event (or a super admin) may edit it.
  if (
    req.user.role !== "super_admin" &&
    !(await adminOwnsEvent(req.user.id, existingEvent))
  ) {
    return res.status(403).json({
      success: false,
      message: "You do not have access to this event",
    });
  }

  // Postponing keeps the original date and never lets an older copy of the
  // edit page undo it (see utils/postponement.js).
  if (updateData.dates !== undefined) {
    updateData.dates = normalizeDatesUpdate(
      existingEvent.dates,
      updateData.dates,
    );
  }

  // A late draft autosave must not unpublish an event that was just published.
  updateData.status = resolveStatusUpdate(
    existingEvent.status,
    updateData.status,
  );
  if (updateData.status === undefined) delete updateData.status;

  // Tickets first: a bad submission (negative price, capacity below what is
  // already sold, ...) is rejected before anything about the event changes.
  if (Array.isArray(priceRanges)) {
    try {
      await syncEventTickets(
        eventId,
        priceRanges.map((pr) => ({
          ticketId: pr.ticketId,
          name: pr.type ?? pr.name,
          price: pr.min ?? pr.price,
          capacity: pr.capacity,
          isActive: pr.isActive,
        })),
      );
    } catch (error) {
      if (error instanceof TicketSyncError) {
        return res.status(error.status).json({
          success: false,
          code: error.code,
          message: error.message,
        });
      }
      throw error;
    }
  }

  let updatedEvent;
  try {
    updatedEvent = await EventService.findByIdAndUpdate(eventId, updateData);
  } finally {
    // Tickets may already have changed above. If saving the event itself
    // fails, readers must still not be served the old cached tickets.
    await clearEventsCache();
    await clearSingleEventCache(eventId);
  }

  if (!updatedEvent) {
    return res.status(404).json({ success: false, message: "Event not found" });
  }

  await clearEventsCache();
  await clearSingleEventCache(eventId);

  if (updatedEvent.status === "cancelled" && ownedEvent.status !== "cancelled") {
    await cancelEventSales(updatedEvent);
  } else if (updatedEvent.status !== "cancelled" && postponementChanged(existingEvent.dates, updatedEvent.dates)) {
    await eventPostponed(updatedEvent);
  }

  try {
    const userId = req.user?.id;
    if (userId) {
      await notificationModel.findOneAndUpdate(
        { userId },
        {
          $push: {
            notifications: {
              title: `Updated Event: ${name || updatedEvent.name}`,
              message: `You have successfully updated the event ${name || updatedEvent.name}.`,
              type: "event",
            },
          },
        },
        { upsert: true, new: true },
      );
    }
  } catch (notifErr) {
    console.error("Failed to create notification for event update", notifErr);
  }

  res.status(200).json({
    success: true,
    event: updatedEvent,
    message: "Event updated successfully",
    ...(heldForApproval && { code: APPROVAL_NEEDED }),
  });
});

// ── ORGANIZER PROFILE (public stats, optional auth) ─────────────────────
// Verifies the access token when one is present but never rejects guests,
// so the profile card works for signed-out visitors too.
const optionalUser = (req) => {
  try {
    return jwt.verify(
      req.cookies?.accessToken,
      process.env.ACCESS_TOKEN_SECRET,
    );
  } catch {
    return null;
  }
};

export const getOrganizerStats = catchAsync(async (req, res, next) => {
  const { eventId } = req.params;

  if (!mongoose.isValidObjectId(eventId)) {
    return next(new AppError("Event not found", 404));
  }

  const event = await Event.findById(eventId).select("adminId deletedAt").lean();
  if (!event || event.deletedAt || !event.adminId) {
    return next(new AppError("Event not found", 404));
  }

  const [profile, eventsCount] = await Promise.all([
    AdminProfile.findById(event.adminId)
      .select("organizationName avatarUrl companyLogo businessType followers")
      .lean(),
    Event.countDocuments({ adminId: event.adminId, deletedAt: null }),
  ]);

  if (!profile) {
    return next(new AppError("Event not found", 404));
  }

  const user = optionalUser(req);

  res.status(200).json({
    success: true,
    organizer: {
      adminId: event.adminId,
      profileId: profile._id,
      organizationName: profile.organizationName,
      avatarUrl: profile.avatarUrl || profile.companyLogo || null,
      businessType: profile.businessType || "Event Organizer",
      eventsCount,
      followersCount: profile.followers?.length || 0,
      // null = signed out (client keeps the button neutral instead of a state)
      isFollowing: user
        ? Boolean(
            profile.followers?.some((f) => String(f) === String(user.id)),
          )
        : null,
    },
  });
});

// Toggles the signed-in user in the organizer's followers list.
export const toggleOrganizerFollow = catchAsync(async (req, res, next) => {
  const { eventId } = req.params;
  const userId = req.user.id;

  const event = await Event.findById(eventId).select("adminId deletedAt").lean();
  if (!event || event.deletedAt || !event.adminId) {
    return next(new AppError("Event not found", 404));
  }

  const profile = await AdminProfile
    .findById(event.adminId)
    .select("followers");
  if (!profile) {
    return next(new AppError("Event not found", 404));
  }

  const isFollowing = profile.followers.some(
    (f) => String(f) === String(userId),
  );

  const updated = await AdminProfile.findByIdAndUpdate(
    event.adminId,
    isFollowing ? { $pull: { followers: userId } } : { $addToSet: { followers: userId } },
    { new: true },
  ).select("followers");

  res.status(200).json({
    success: true,
    isFollowing: !isFollowing,
    followersCount: updated.followers.length,
  });
});
