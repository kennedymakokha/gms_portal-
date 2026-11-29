
import { Schema, model, Document, Types } from "mongoose";

export interface IPharmacy extends Document {
  name: string;
  phone_number?: string;
  email?: string;
  address?: string;
  registration_number?: string;
  kra_pin?: string;
  logo?: string;
  website?: string;

  branding: {
    primaryColor: string;
    secondaryColor: string;
    tagline?: string;
    favicon?: string;
  };

  currency: string;
  timezone: string;

  settings: {
    tax_enabled: boolean;
    tax_rate: number;
    low_stock_alerts: boolean;
    expiry_alerts: boolean;
    pending_order_alerts: boolean;
  };

  createdBy: Types.ObjectId;
  isActive: boolean;
}

const PharmacySchema = new Schema<IPharmacy>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    phone_number: {
      type: String,
      trim: true,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
    },

    address: {
      type: String,
      trim: true,
    },

    registration_number: {
      type: String,
      trim: true,
    },

    kra_pin: {
      type: String,
      trim: true,
    },

    logo: {
      type: String,
      default: "",
    },

    website: {
      type: String,
      trim: true,
      default: "",
    },

    // Pharmacy-specific visual identity
    branding: {
      primaryColor: {
        type: String,
        default: "#16833a",
        trim: true,
      },

      secondaryColor: {
        type: String,
        default: "#12366a",
        trim: true,
      },

      tagline: {
        type: String,
        trim: true,
        default: "Your health, our priority.",
      },

      favicon: {
        type: String,
        default: "",
      },
    },

    currency: {
      type: String,
      default: "KES",
    },

    timezone: {
      type: String,
      default: "Africa/Nairobi",
    },

    settings: {
      tax_enabled: {
        type: Boolean,
        default: false,
      },

      tax_rate: {
        type: Number,
        default: 0,
        min: 0,
      },

      low_stock_alerts: {
        type: Boolean,
        default: true,
      },

      expiry_alerts: {
        type: Boolean,
        default: true,
      },

      pending_order_alerts: {
        type: Boolean,
        default: true,
      },
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "tb_user",
      required: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Useful for pharmacy-specific lookups
PharmacySchema.index({ isActive: 1 });

export default model<IPharmacy>("Pharmacy", PharmacySchema);
