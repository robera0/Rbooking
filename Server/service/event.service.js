import { Event } from "../models/events.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";

const isType = (type) => typeof type === "string" && Object.hasOwn(Event.discriminators, type);

// Older copies of the edit page may send "" or "undefined" here. Such a value
// is left out, so it cannot stop the rest of the event from being saved.
const USABLE = {
  familyFriendly: (value) => /^(true|false)$/.test(String(value)),
  durationDays: (value) => value !== "" && Number.isFinite(Number(value)),
  artist: (value) => value !== null && typeof value === "object" && !Array.isArray(value),
  category: (value) => typeof value === "string" && value !== "",
};
const usable = (data) =>
  Object.fromEntries(Object.entries(data).filter(([name, value]) => !Object.hasOwn(USABLE, name) || USABLE[name](value)));

const knownType = async (id, wanted) => {
  if (isType(wanted)) return wanted;
  const stored = (await Event.findById(id).select("type").lean())?.type;
  return isType(stored) ? stored : undefined;
};

class EventService {
  static async create(eventData) {
    return await Event.create(eventData);
  }

  static async findByIdAndUpdate(id, eventData) {
    const type = await knownType(id, eventData.type);
    // Without the type Mongoose silently drops the fields only that type has
    // (genre, stages, category), and any change of the type itself.
    return await Event.findByIdAndUpdate(id, { ...usable(eventData), ...(type && { type }) }, {
      new: true,
      overwriteDiscriminatorKey: true,
    });
  }

  static async findById(id) {
    const event = await Event.findById(id).populate({
      path: "comments", // This is the array of Comment documents in Event
      populate: [
        {
          path: "user", // The user who created the comment document
          model: "User",
          select: "fullName avatarUrl",
        },
        {
          path: "comment.userId", // Nested path for individual comments
          model: "userprofiles",
          select: "fullName avatarUrl",
        },
      ],
    }).populate({
      path: "adminId",
      model: "AdminProfile",
      select: "paymentMethods organizationName avatarUrl businessType",
    });

    // Fallback for legacy events where adminId was mistakenly saved as userId
    if (event && !event.adminId) {
      const rawEvent = await Event.findById(id).lean();
      if (rawEvent && rawEvent.adminId) {
        const profile = await AdminProfile.findOne({ userId: rawEvent.adminId }).select("paymentMethods organizationName");
        if (profile) {
          event.adminId = profile;
        }
      }
    }

    return event;
  }
  static find(query = {}) {
    return Event.find(query).lean();
  }

  static async findAll() {
    return await Event.find().lean();
  }

  static async deleteById(id) {
    return await Event.findByIdAndDelete(id);
  }
  static async deleteMany(eventIds) {
    return await Event.deleteMany({ _id: { $in: eventIds } });
  }

  static async countDocuments(query = {}) {
    return await Event.countDocuments(query);
  }
}

export default EventService;
