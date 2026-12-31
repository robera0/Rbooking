import mongoose from "mongoose";

// Price range
export const PriceRangeSchema = new mongoose.Schema(
  {
    type: String,
    currency: String,
    isFree: { type: Boolean, default: false },
    min: Number,
    max: Number,
    capacity: Number,
    activeFrom: Date,
    activeUntil: Date,
    isActive: Boolean,
  },
  { _id: false },
);

// Dates
export const DatesSchema = new mongoose.Schema(
  {
    start: {
      localDate: String, // "2024-08-15"
      localTime: String, // "20:00:00"
      dateTime: Date, // UTC (BEST for queries)
    },
    end: {
      localDate: String,
      localTime: String,
      dateTime: Date,
    },
    timezone: String,
    status: {
      code: String, // onsale, cancelled, postponed,upcoming
    },
    // Set while the event is postponed: where it was originally scheduled, and
    // whether the new date is still to be announced. Tickets bought before the
    // postponement stay valid; the gate scan never looks at the date.
    postponedFrom: {
      dateTime: Date,
      localDate: String,
      localTime: String,
    },
    dateTbd: Boolean,
    access: {
      startDateTime: Date,
    },
  },
  { _id: false },
);

// Classification
export const ClassificationSchema = new mongoose.Schema(
  {
    primary: Boolean,
    segment: {
      name: String, // Music, Festival, Sports
    },
    genre: {
      name: String, // Rock, Cultural, etc.
    },
    subGenre: {
      name: String,
    },
    family: Boolean,
  },
  { _id: false },
);
// RATING SCHEMA

const RatingSchema = new mongoose.Schema(
  {
    score: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    outOf: {
      type: Number,
      default: 5,
    },
    reviews: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false },
);

// AMENITY SCHEMA

const AmenitySchema = new mongoose.Schema(
  {
    activity: [{ type: String }],
    payment_method: [{ type: String }],
    safety: [{ type: String }],
    other: [{ type: String }],
  },
  { _id: false },
);

// Invitation poster design. The editor only exposes these fields; unknown
// keys are stripped by the server before saving.
const InvitationTextLayerSchema = new mongoose.Schema(
  {
    visible: Boolean,
    text: String,
    x: Number,
    y: Number,
    size: Number,
    color: String,
    opacity: Number,
    weight: Number,
    font: String,
    tracking: Number,
    maxWidth: Number,
  },
  { _id: false },
);

const InvitationQrLayerSchema = new mongoose.Schema(
  {
    visible: Boolean,
    x: Number,
    y: Number,
    size: Number,
    padding: Number,
    bg: String,
    radius: Number,
  },
  { _id: false },
);

const InvitationLayoutSchema = new mongoose.Schema(
  {
    overlay: Number,
    label: InvitationTextLayerSchema,
    eventName: InvitationTextLayerSchema,
    qr: InvitationQrLayerSchema,
    caption: InvitationTextLayerSchema,
    guest: InvitationTextLayerSchema,
  },
  { _id: false },
);

const InvitationBackgroundSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["preset", "image"] },
    id: String,
    url: String,
  },
  { _id: false },
);

const InvitationDesignSchema = new mongoose.Schema(
  {
    layout: InvitationLayoutSchema,
    background: InvitationBackgroundSchema,
  },
  { _id: false },
);

//  BASE EVENT SCHEMA

const BaseEventSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      enum: ["generic", "concert", "festival"],
      default: "generic",
    },
    // When off, the public page hides how many tickets are left.
    showAvailability: { type: Boolean, default: true },
    // Optional form filled in once per ticket (see utils/registrationForm.js).
    registrationForm: {
      enabled: { type: Boolean, default: false },
      fields: {
        type: [
          {
            _id: false,
            id: String,
            type: { type: String },
            label: String,
            required: Boolean,
            options: [String],
          },
        ],
        default: [],
      },
    },
    // Optional music: only a validated type + id are kept, never the pasted URL.
    spotifyType: {
      type: String,
      enum: ["track", "album", "playlist"],
      default: null,
    },
    spotifyId: {
      type: String,
      match: [/^[A-Za-z0-9]{22}$/, "Invalid Spotify id"],
      default: null,
    },
    // Optional plain-text label shown on the cover's now-playing bar.
    spotifyTitle: { type: String, default: null, maxlength: 120 },
    status: String,
    isFeatured: { type: Boolean, default: false },
    // Soft delete keeps orders/transactions pointing at a real event.
    deletedAt: { type: Date, default: null },
    invitation: {
      enabled: { type: Boolean, default: false },
      design: { type: InvitationDesignSchema, default: null, select: false },
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminProfile",
      required: true,
    },
    name: String,
    // The "Artist / host" box is on the form for every type of event.
    artist: {
      name: String,
      supporting: [String],
    },
    desc: String,
    url: String,
    locale: String,
    pictures: [String],
    info: String,
    policies: [
      {
        header: String,
        descriptions: String,
      },
    ],
    priceRanges: [PriceRangeSchema],
    dates: DatesSchema,
    classifications: [ClassificationSchema],
    sales: {
      public: {
        startDateTime: Date,
        endDateTime: Date,
      },
      presales: [
        {
          name: String,
          startDateTime: Date,
          endDateTime: Date,
        },
      ],
    },
    links: {
      self: {
        href: String, // current event ,we gone fetch the related event with link instead of hard coding it
      },
      attractions: [{ href: String }], // related artist
      venues: {
        name: {
          type: String,
          required: true,
        },
        city: String,
        address: String,
        pictures: [String],
      },
    },
    rating: RatingSchema,
    amenities: AmenitySchema,
    comments: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Comment",
      },
    ],
  },

  {
    discriminatorKey: "type",
    timestamps: true,
  },
);
BaseEventSchema.index({ type: 1 });
BaseEventSchema.index({ adminId: 1, status: 1 });
BaseEventSchema.index({ status: 1, "dates.start.dateTime": 1 });
BaseEventSchema.index({ deletedAt: 1, createdAt: -1 });

export const Event = mongoose.model("Event", BaseEventSchema);

// CONCERT SCHEMA

const ConcertSchema = new mongoose.Schema({
  musicGenre: [String],
  familyFriendly: {
    type: Boolean,
    default: false,
  },
});

export const Concert = Event.discriminator("concert", ConcertSchema);

//  FESTIVAL SCHEMA

const FestivalSchema = new mongoose.Schema({
  durationDays: Number,
  stages: [String],
  familyFriendly: Boolean,
});

export const Festival = Event.discriminator("festival", FestivalSchema);

// GENERIC EVENT SCHEMA

const GenericEventSchema = new mongoose.Schema({
  category: {
    type: String,
    enum: [
      "sports",
      "conference",
      "expo",
      "community",
      "corporate",
      "religious",
      "exhibition",
      "other",
    ],
    lowercase: true, // normalize "Sports" → "sports" automatically
  },
});
export const GenericEvent = Event.discriminator("generic", GenericEventSchema);
