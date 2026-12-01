import { Response } from "express";
import { Types } from "mongoose";

import { AuthRequest } from "../middleware/auth";
import Prescription from "../models/prescriptionModel";
import Medicine from "../models/medicineModel";

const ALLOWED_FREQUENCIES = [
  "OD",
  "BD",
  "TID",
  "TDS",
  "QID",
  "PRN",
  "Mane",
  "Nocte",
  "STAT",
];

const getPharmacyId = (req: AuthRequest): Types.ObjectId | null => {
  const pharmacyId = req.user?.pharmacyId;

  if (!pharmacyId || !Types.ObjectId.isValid(pharmacyId)) {
    return null;
  }

  return new Types.ObjectId(pharmacyId);
};

const generateReference = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `RX-${year}${month}${day}-${Date.now().toString().slice(-6)}`;
};

const prescriptionPopulate = (pharmacyId: Types.ObjectId) => [
  {
    path: "medicine",
    select: "name batch",
    match: { pharmacy: pharmacyId },
  },
  {
    path: "medicines.medicine",
    select: "name batch",
    match: { pharmacy: pharmacyId },
  },
];

// GET ALL PRESCRIPTIONS
export const getPrescriptions = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const pharmacyId = getPharmacyId(req);

    if (!pharmacyId) {
      return res.status(403).json({
        success: false,
        message: "Pharmacy access is required",
      });
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();

    const filter: Record<string, any> = {
      pharmacy: pharmacyId,
    };

    if (status && ["Pending", "Verified"].includes(status)) {
      filter.status = status;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");

      filter.$or = [
        { reference: regex },
        { patient: regex },
        { medicineName: regex },
        { "medicines.medicineName": regex },
      ];
    }

    const [prescriptions, total] = await Promise.all([
      Prescription.find(filter)
        .populate(prescriptionPopulate(pharmacyId))
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Prescription.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: prescriptions,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get prescriptions error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch prescriptions",
    });
  }
};

// GET PRESCRIPTION BY ID
export const getPrescriptionById = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const pharmacyId = getPharmacyId(req);

    if (!pharmacyId) {
      return res.status(403).json({
        success: false,
        message: "Pharmacy access is required",
      });
    }

    if (!Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid prescription ID",
      });
    }

    const prescription = await Prescription.findOne({
      _id: req.params.id,
      pharmacy: pharmacyId,
    }).populate(prescriptionPopulate(pharmacyId));

    if (!prescription) {
      return res.status(404).json({
        success: false,
        message: "Prescription not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: prescription,
    });
  } catch (error) {
    console.error("Get prescription error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch prescription",
    });
  }
};

// CREATE PRESCRIPTION
export const createPrescription = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const pharmacyId = getPharmacyId(req);

    if (!pharmacyId) {
      return res.status(403).json({
        success: false,
        message: "Pharmacy access is required",
      });
    }

    const patient = String(req.body.patient || "").trim();
    const notes = String(req.body.notes || "").trim();

    // Accept the new medicines array and legacy single-medicine requests.
    const requestedMedicines = Array.isArray(req.body.medicines)
      ? req.body.medicines
      : req.body.medicine
        ? [
            {
              medicine: req.body.medicine,
              dose: req.body.dose,
              frequency: req.body.frequency,
              duration: req.body.duration,
              quantity: req.body.quantity,
              instructions: req.body.instructions,
            },
          ]
        : [];

    if (!patient || requestedMedicines.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Patient name and at least one medicine are required",
      });
    }

    if (requestedMedicines.length > 30) {
      return res.status(400).json({
        success: false,
        message: "A prescription cannot contain more than 30 medicines",
      });
    }

    const normalizedMedicines: Array<{
      medicineId: string;
      dose: string;
      frequency: string;
      duration: string;
      quantity: number;
      instructions: string;
    }> = [];

    for (let index = 0; index < requestedMedicines.length; index++) {
      const item = requestedMedicines[index];

      if (!item || typeof item !== "object") {
        return res.status(400).json({
          success: false,
          message: `Invalid medicine entry at position ${index + 1}`,
        });
      }

      const medicineId = String(item.medicine || "").trim();
      const dose = String(item.dose || "").trim();
      const frequency = String(item.frequency || "").trim();
      const duration = String(item.duration || "").trim();
      const quantity = Number(item.quantity);
      const instructions = String(item.instructions || "").trim();

      if (!Types.ObjectId.isValid(medicineId)) {
        return res.status(400).json({
          success: false,
          message: `Select a valid medicine for entry ${index + 1}`,
        });
      }

      if (!dose || !frequency || !duration) {
        return res.status(400).json({
          success: false,
          message: `Dose, frequency and duration are required for entry ${index + 1}`,
        });
      }

      if (!ALLOWED_FREQUENCIES.includes(frequency)) {
        return res.status(400).json({
          success: false,
          message: `Invalid frequency for entry ${index + 1}`,
        });
      }

      if (!Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({
          success: false,
          message: `Quantity must be a positive whole number for entry ${index + 1}`,
        });
      }

      normalizedMedicines.push({
        medicineId,
        dose,
        frequency,
        duration,
        quantity,
        instructions,
      });
    }

    const medicineIds = [
      ...new Set(normalizedMedicines.map((item) => item.medicineId)),
    ];

    const medicineRecords = await Medicine.find({
      _id: {
        $in: medicineIds.map((id) => new Types.ObjectId(id)),
      },
      pharmacy: pharmacyId,
      isDeleted: { $ne: true },
    }).select("_id name");

    if (medicineRecords.length !== medicineIds.length) {
      return res.status(404).json({
        success: false,
        message: "One or more selected medicines were not found in your pharmacy",
      });
    }

    const medicineMap = new Map(
      medicineRecords.map((medicine) => [
        medicine._id.toString(),
        medicine,
      ])
    );

    const medicines = normalizedMedicines.map((item) => {
      const medicine = medicineMap.get(item.medicineId)!;

      return {
        medicine: medicine._id,
        medicineName: medicine.name,
        dose: item.dose,
        frequency: item.frequency,
        duration: item.duration,
        quantity: item.quantity,
        instructions: item.instructions,
      };
    });

    const firstMedicine = medicines[0];

    const prescription = await Prescription.create({
      reference: generateReference(),
      patient,

      // Keep legacy fields synchronized with the first medicine.
      medicine: firstMedicine.medicine,
      medicineName: firstMedicine.medicineName,

      medicines,
      notes,
      status: "Pending",
      pharmacy: pharmacyId,
    });

    return res.status(201).json({
      success: true,
      message: "Prescription recorded successfully",
      data: prescription,
    });
  } catch (error) {
    console.error("Create prescription error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to record prescription",
    });
  }
};

// VERIFY PRESCRIPTION
export const verifyPrescription = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const pharmacyId = getPharmacyId(req);

    if (!pharmacyId) {
      return res.status(403).json({
        success: false,
        message: "Pharmacy access is required",
      });
    }

    if (!Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid prescription ID",
      });
    }

    const prescription = await Prescription.findOneAndUpdate(
      {
        _id: req.params.id,
        pharmacy: pharmacyId,
        status: "Pending",
      },
      {
        $set: {
          status: "Verified",
          verifiedAt: new Date(),
        },
      },
      {
        new: true,
        runValidators: true,
      }
    ).populate(prescriptionPopulate(pharmacyId));

    if (!prescription) {
      const existing = await Prescription.exists({
        _id: req.params.id,
        pharmacy: pharmacyId,
      });

      return res.status(existing ? 409 : 404).json({
        success: false,
        message: existing
          ? "Prescription has already been verified"
          : "Prescription not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Prescription verified successfully",
      data: prescription,
    });
  } catch (error) {
    console.error("Verify prescription error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to verify prescription",
    });
  }
};
