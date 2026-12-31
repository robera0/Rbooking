import mongoose from "mongoose";
import { resolvePackages, presentPackage } from "../utils/addonPackages.js";

const platformSettingSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: "platform", trim: true },
    commissionRate: {
      type: Number,
      default: 0.1,
      min: 0,
      max: 1,
    },
    currency: { type: String, default: "ETB", trim: true },
    timezone: { type: String, default: "Africa/Addis_Ababa", trim: true },
    supportEmail: { type: String, default: "", trim: true },
    // Only values a super admin changed; see utils/platformLimits.js.
    limits: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Website tracking; see service/insightSettings.service.js.
    insights: { type: mongoose.Schema.Types.Mixed, default: {} },
    allowManualPayments: { type: Boolean, default: false },
    // Where Telegram buyers pay: inside the mini app, on the website, or
    // not at all (free tickets only). See service/telegramPayment.service.js.
    telegramPayment: { type: String, enum: ["in_app", "website", "off"], default: "in_app" },
    // Paid extras organizers can order for an event (wristbands, gate staff).
    addons: {
      wristband: {
        enabled: { type: Boolean, default: false },
        pricePerUnit: { type: Number, default: 0, min: 0 },
      },
      gateStaff: {
        enabled: { type: Boolean, default: false },
        // Per person, per event.
        pricePerPerson: { type: Number, default: 0, min: 0 },
      },
      // What organizers can order. Validated by utils/addonPackageSchema.js.
      packages: { type: [mongoose.Schema.Types.Mixed], default: undefined },
      // True once the super admin has saved a list, even an empty one. Until
      // then the two prices above are shown as default packages.
      packagesSaved: { type: Boolean, default: false },
      payment: {
        telebirrPhone: { type: String, default: "", trim: true },
        // Exactly as Telebirr prints it; receipts are matched on this name.
        receiverName: { type: String, default: "", trim: true },
      },
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

export const PlatformSetting = mongoose.model(
  "PlatformSetting",
  platformSettingSchema,
);

// Lean reads skip schema defaults, so documents created before add-ons existed
// have no `addons` field. Fill the gaps without mutating the input.
export function normalizeAddons(addons) {
  const a = addons || {};
  return {
    wristband: {
      enabled: Boolean(a.wristband?.enabled),
      pricePerUnit: Number(a.wristband?.pricePerUnit) || 0,
    },
    gateStaff: {
      enabled: Boolean(a.gateStaff?.enabled),
      pricePerPerson: Number(a.gateStaff?.pricePerPerson) || 0,
    },
    packages: resolvePackages(a).map(presentPackage),
    packagesSaved: Boolean(a.packagesSaved),
    payment: {
      telebirrPhone: a.payment?.telebirrPhone || "",
      receiverName: a.payment?.receiverName || "",
    },
  };
}

// One platform document, created on first read. Kept as a helper so callers
// never have to care whether the document exists yet.
export async function getPlatformSetting() {
  const setting = await PlatformSetting.findOneAndUpdate(
    { key: "platform" },
    { $setOnInsert: { key: "platform" } },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
      lean: true,
    },
  );
  return { ...setting, addons: normalizeAddons(setting?.addons) };
}
