import mongoose, { Document, Schema, Types } from "mongoose";

export type PrescriptionStatus = "Pending" | "Verified";

export interface IPrescriptionMedicine {
  medicine: Types.ObjectId;
  medicineName: string;
  dose: string;
  frequency: string;
  duration: string;
  quantity: number;
  instructions?: string;
}

export interface IPrescription extends Document {
  pharmacy: Types.ObjectId;
  reference: string;
  patient: string;

  // Legacy fields retained for existing prescriptions.
  medicine: Types.ObjectId;
  medicineName: string;

  // Supports multiple medicines on one prescription.
  medicines?: IPrescriptionMedicine[];

  notes?: string;
  status: PrescriptionStatus;
  verifiedAt?: Date | null;
}

const prescriptionMedicineSchema = new Schema<IPrescriptionMedicine>(
  {
    medicine: {
      type: Schema.Types.ObjectId,
      ref: "Medicine",
      required: true,
    },
    medicineName: {
      type: String,
      required: true,
      trim: true,
    },
    dose: {
      type: String,
      required: true,
      trim: true,
    },
    frequency: {
      type: String,
      required: true,
      trim: true,
    },
    duration: {
      type: String,
      required: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    instructions: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const prescriptionSchema = new Schema<IPrescription>(
  {
    pharmacy: {
      type: Schema.Types.ObjectId,
      ref: "Pharmacy",
      required: true,
      index: true,
    },
    reference: {
      type: String,
      required: true,
      trim: true,
    },
    patient: {
      type: String,
      required: true,
      trim: true,
    },

    // First medicine is mirrored here for backward compatibility.
    medicine: {
      type: Schema.Types.ObjectId,
      ref: "Medicine",
      required: true,
    },
    medicineName: {
      type: String,
      required: true,
      trim: true,
    },

    medicines: {
      type: [prescriptionMedicineSchema],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["Pending", "Verified"],
      default: "Pending",
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

prescriptionSchema.index(
  { pharmacy: 1, reference: 1 },
  { unique: true }
);

prescriptionSchema.index({ pharmacy: 1, patient: 1 });
prescriptionSchema.index({ pharmacy: 1, createdAt: -1 });

export default mongoose.model<IPrescription>(
  "Prescription",
  prescriptionSchema
);
