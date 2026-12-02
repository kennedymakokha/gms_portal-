
import { Response } from "express";
import mongoose, { Types } from "mongoose";

import {
  AuthRequest,
} from "../middleware/auth";

import Pharmacy from "../models/pharmacyModel";
import Branch from "../models/branchModel";
import Counter from "../models/CounterModel";
import User, { UserRole } from "../models/userModel";

import { getPagination } from "../utils/pagination";
import { parseQueryParam } from "../utils/queryParser";
import { Format_phone_number } from "../utils/formatNUmber";

// ======================================================
// GET PHARMACIES
// ======================================================

export const getPharmacys = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { page, limit, skip } = getPagination(
      req.query.page as string,
      req.query.limit as string
    );

    const search = parseQueryParam(req.query.search as string);

    const filter: any = {
      isActive: true,
    };

    if (search) {
      filter.$or = [
        { name: search },
        { phone_number: search },
        { email: search },
        { address: search },
      ];
    }

    const [pharmacies, total] = await Promise.all([
      Pharmacy.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Pharmacy.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: pharmacies,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error: any) {
    console.error("Error fetching pharmacies:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// PLATFORM ADMIN: GET PHARMACY DETAILS
// Includes pharmacy, branches and staff
// ======================================================

export const getPharmacyById = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    if (req.user?.role !== UserRole.platform_admin) {
      return res.status(403).json({
        success: false,
        message: "Platform administrator access required",
      });
    }
    
    const { _id } = req.params;

    if (!Types.ObjectId.isValid(_id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid pharmacy ID",
      });
    }

    const pharmacy = await Pharmacy.findById(_id).lean();

    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: "Pharmacy not found",
      });
    }

    const [branches, staff] = await Promise.all([
      Branch.find({
        pharmacy: pharmacy._id,
        isDeleted: { $ne: true },
      }).sort({ createdAt: 1 }).lean(),

      User.find({
        pharmacy: pharmacy._id,
        isDeleted: { $ne: true },
      })
        .select("-password -__v")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        pharmacy,
        branches,
        staff,
        statistics: {
          totalBranches: branches.length,
          totalStaff: staff.length,
          activeStaff: staff.filter(
            (user) => user.status === "active"
          ).length,
          inactiveStaff: staff.filter(
            (user) => user.status !== "active"
          ).length,
        },
      },
    });
  } catch (error: any) {
    console.error("Get pharmacy details error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch pharmacy details",
    });
  }
};

// ======================================================
// CREATE PHARMACY
// Existing pharmacy creation workflow
// ======================================================

export const createPharmacy = async (
  req: AuthRequest,
  res: Response
) => {
  const session = await mongoose.startSession();

  try {
    // Support both JSON requests and multipart logo uploads.
    let body: any = req.body;

    if (typeof req.body.payload === "string") {
      try {
        body = JSON.parse(req.body.payload);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid pharmacy settings payload",
        });
      }
    }

    const {
      name,
      phone_number,
      email,
      address,
      registration_number,
      kra_pin,
      logo,
      website,
      branding,
    } = body;


    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Pharmacy name is required",
      });
    }

    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    let result: any;

    await session.withTransaction(async () => {
      const admin = await User.findById(req.user!.id).session(session);

      if (!admin) {
        throw new Error("Authenticated administrator was not found");
      }

      const [pharmacy] = await Pharmacy.create(
        [
          {
            name: name.trim(),
            phone_number,
            email,
            address,
            registration_number,
            kra_pin,
            logo,
            website,

            branding: {
              primaryColor: branding?.primaryColor || "#16833a",
              secondaryColor: branding?.secondaryColor || "#12366a",
              tagline:
                branding?.tagline || "Your health, our priority.",
              favicon: branding?.favicon || "",
            },

            currency: "KES",
            timezone: "Africa/Nairobi",
            createdBy: admin._id,
            isActive: true,
          },
        ],
        { session }
      );

      const [mainBranch] = await Branch.create(
        [
          {
            branchName: "Main Branch",
            uuid: `MAIN-${pharmacy._id}`,
            pharmacy: pharmacy._id,
            created_by: admin._id,
            phone_number: phone_number || admin.phone_number,
            address: address || "Main Branch",
            isDeleted: false,
            deletedAt: null,
            departments: [],
          },
        ],
        { session }
      );

      admin.pharmacy = pharmacy._id;
      admin.branch = mainBranch._id;

      await admin.save({ session });

      await Counter.findOneAndUpdate(
        {
          pharmacy: pharmacy._id,
          branch: mainBranch._id,
          key: "default",
        },
        {
          $setOnInsert: {
            pharmacy: pharmacy._id,
            branch: mainBranch._id,
            key: "default",
            seq: 0,
          },
        },
        {
          upsert: true,
          new: true,
          session,
        }
      );

      result = {
        pharmacy,
        branch: mainBranch,
        administrator: {
          id: admin._id,
          name: admin.name,
          username: admin.username,
          role: admin.role,
        },
      };
    });

    return res.status(201).json({
      success: true,
      message: "Pharmacy and Main Branch created successfully",
      data: result,
    });
  } catch (error: any) {
    console.error("Error creating pharmacy:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create pharmacy",
    });
  } finally {
    await session.endSession();
  }
};

// ======================================================
// PLATFORM ADMIN: REGISTER PHARMACY
// Creates pharmacy, main branch, first admin and counter
// ======================================================

export const registerPharmacy = async (
  req: AuthRequest,
  res: Response
) => {
  const session = await mongoose.startSession();

  try {
    // Multipart registration sends the pharmacy data as JSON in `payload`.
    let body: any = req.body;

    if (typeof body.payload === "string") {
      try {
        body = JSON.parse(body.payload);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid pharmacy registration payload",
        });
      }
    }

    // Verify platform administrator
    if (req.user?.role !== UserRole.platform_admin) {
      return res.status(403).json({
        success: false,
        message: "Platform administrator access required",
      });
    }

    if (!req.user?.id || !Types.ObjectId.isValid(req.user.id)) {
      return res.status(401).json({
        success: false,
        message: "Invalid platform administrator",
      });
    }

    // --------------------------------------------------
    // PHARMACY DETAILS
    // --------------------------------------------------

    const name = String(body.name || "").trim();

    const phoneNumber = String(
      body.phone_number || ""
    ).trim();

    const email = String(
      body.email || ""
    ).trim().toLowerCase();

    const address = String(
      body.address || ""
    ).trim();

    const registrationNumber = String(
      body.registration_number || ""
    ).trim();

    const kraPin = String(
      body.kra_pin || ""
    ).trim().toUpperCase();

    const forwardedProtocol = String(
      req.headers["x-forwarded-proto"] || req.protocol
    ).split(",")[0].trim();

    const publicApiUrl = String(
      process.env.PUBLIC_API_URL ||
      `${forwardedProtocol}://${req.get("host")}`
    ).replace(/\/+$/, "");

    const logo = req.file
      ? `${publicApiUrl}/uploads/pharmacies/${req.file.filename}`
      : String(body.logo || "").trim();

    const website = String(
      body.website || ""
    ).trim();

    // --------------------------------------------------
    // FIRST PHARMACY ADMINISTRATOR
    // --------------------------------------------------

    const adminDetails = body.admin || {};

    const adminName = String(
      adminDetails.name || ""
    ).trim();

    const adminUsername = String(
      adminDetails.username || ""
    ).trim().toLowerCase();

    const adminPhone = String(
      adminDetails.phone_number || ""
    ).trim();

    const adminEmail = String(
      adminDetails.email || ""
    ).trim().toLowerCase();

    const adminPassword = String(
      adminDetails.password || ""
    );

    // --------------------------------------------------
    // VALIDATION
    // --------------------------------------------------

    if (!name || !phoneNumber || !address) {
      return res.status(400).json({
        success: false,
        message:
          "Pharmacy name, phone number and address are required",
      });
    }

    if (
      !adminName ||
      !adminUsername ||
      !adminPhone ||
      !adminPassword
    ) {
      return res.status(400).json({
        success: false,
        message:
          "First administrator name, username, phone number and password are required",
      });
    }

    if (!/^[a-z0-9._-]{3,30}$/.test(adminUsername)) {
      return res.status(400).json({
        success: false,
        message:
          "Username must be 3-30 characters and contain only letters, numbers, dots, underscores or hyphens",
      });
    }

    if (adminPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message:
          "Administrator password must contain at least 8 characters",
      });
    }

    if (
      adminEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid administrator email address",
      });
    }

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pharmacy email address",
      });
    }

    // --------------------------------------------------
    // FORMAT PHONE NUMBERS
    // --------------------------------------------------

    const formattedPhone = await Format_phone_number(phoneNumber);
    const formattedAdminPhone = await Format_phone_number(adminPhone);

    // --------------------------------------------------
    // PHARMACY SETTINGS
    // --------------------------------------------------

    const currency = String(
      body.currency || "KES"
    ).trim().toUpperCase();

    const timezone = String(
      body.timezone || "Africa/Nairobi"
    ).trim();

    const brandingInput = body.branding || {};
    const settingsInput = body.settings || {};

    const primaryColor = String(
      brandingInput.primaryColor || "#16833a"
    );

    const secondaryColor = String(
      brandingInput.secondaryColor || "#12366a"
    );

    if (
      !/^#[0-9a-fA-F]{6}$/.test(primaryColor) ||
      !/^#[0-9a-fA-F]{6}$/.test(secondaryColor)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pharmacy branding colors",
      });
    }

    const taxRate = Number(settingsInput.tax_rate ?? 0);

    if (
      !Number.isFinite(taxRate) ||
      taxRate < 0 ||
      taxRate > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Tax rate must be between 0 and 100",
      });
    }

    const branding = {
      primaryColor,
      secondaryColor,
      tagline: String(
        brandingInput.tagline || "Your health, our priority."
      ).trim(),
      favicon: String(brandingInput.favicon || "").trim(),
    };

    const settings = {
      tax_enabled: settingsInput.tax_enabled === true,
      tax_rate: taxRate,
      low_stock_alerts: settingsInput.low_stock_alerts !== false,
      expiry_alerts: settingsInput.expiry_alerts !== false,
      pending_order_alerts:
        settingsInput.pending_order_alerts !== false,
    };

    // --------------------------------------------------
    // CHECK GLOBAL USERNAME
    // --------------------------------------------------

    const existingUsername = await User.findOne({
      username: adminUsername,
      isDeleted: { $ne: true },
    }).select("_id");

    if (existingUsername) {
      return res.status(409).json({
        success: false,
        message: "Administrator username is already taken",
      });
    }

    // --------------------------------------------------
    // TRANSACTION
    // --------------------------------------------------

    let result: any;

    await session.withTransaction(async () => {
      // 1. Create pharmacy
      const [pharmacy] = await Pharmacy.create(
        [
          {
            name,
            phone_number: formattedPhone,
            email: email || undefined,
            address,
            registration_number: registrationNumber || undefined,
            kra_pin: kraPin || undefined,
            logo: logo || undefined,
            website,
            currency,
            timezone,
            branding,
            settings,
            createdBy: new Types.ObjectId(req.user!.id),
            isActive: true,
          },
        ],
        { session }
      );

      // 2. Create main branch
      const [mainBranch] = await Branch.create(
        [
          {
            branchName: "Main Branch",
            uuid: `MAIN-${pharmacy._id}`,
            pharmacy: pharmacy._id,
            created_by: new Types.ObjectId(req.user!.id),
            phone_number: formattedPhone,
            address,
            isDeleted: false,
            deletedAt: null,
            departments: [],
          },
        ],
        { session }
      );

      // 3. Create first pharmacy administrator
      const admin = new User({
        name: adminName,
        username: adminUsername,
        phone_number: formattedAdminPhone,
        email: adminEmail || undefined,
        password: adminPassword,

        role: UserRole.admin,

        pharmacy: pharmacy._id,
        branch: mainBranch._id,

        createdBy: new Types.ObjectId(req.user!.id),

        status: "active",
        isDeleted: false,
        deletedAt: null,
      });

      // User model pre-save hook hashes the password.
      await admin.save({ session });

      // 4. Initialize main branch counter
      await Counter.findOneAndUpdate(
        {
          pharmacy: pharmacy._id,
          branch: mainBranch._id,
          key: "default",
        },
        {
          $setOnInsert: {
            pharmacy: pharmacy._id,
            branch: mainBranch._id,
            key: "default",
            seq: 0,
          },
        },
        {
          upsert: true,
          new: true,
          session,
        }
      );

      const adminObject = admin.toObject();

      const {
        password: _password,
        ...safeAdmin
      } = adminObject;

      result = {
        pharmacy,
        branch: mainBranch,
        administrator: safeAdmin,
      };
    });

    return res.status(201).json({
      success: true,
      message: "Pharmacy registered successfully",
      data: result,
    });
  } catch (error: any) {
    console.error("Register pharmacy error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message:
          "An account with the supplied username, phone number or email already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to register pharmacy",
    });
  } finally {
    await session.endSession();
  }
};

// ======================================================
// UPDATE PHARMACY
// ======================================================

export const updatePharmacy = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { uuid } = req.params;

    const {
      name,
      phone_number,
      email,
      address,
      registration_number,
      kra_pin,
      logo,
    } = req.body;

    const pharmacy = await Pharmacy.findOneAndUpdate(
      { uuid },
      {
        $set: {
          name,
          phone_number,
          email,
          address,
          registration_number,
          kra_pin,
          logo,
        },
      },
      { new: true, runValidators: true }
    );

    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: "Pharmacy not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Pharmacy updated successfully",
      data: pharmacy,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// HARD DELETE PHARMACY
// ======================================================

export const harddeletePharmacy = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;

    const pharmacy = await Pharmacy.findOneAndDelete({ uuid: id });

    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: "Pharmacy not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Pharmacy deleted successfully",
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// DEACTIVATE PHARMACY
// ======================================================

export const deletePharmacy = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;

    const pharmacy = await Pharmacy.findOneAndUpdate(
      { uuid: id, isActive: true },
      { $set: { isActive: false } },
      { new: true }
    );

    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: "Pharmacy not found or already inactive",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Pharmacy deactivated successfully",
      data: pharmacy,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// GET LOGGED-IN USER'S PHARMACY
// ======================================================

export const getMyPharmacy = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const pharmacyId = req.user?.pharmacyId;

    if (!pharmacyId) {
      return res.status(403).json({
        success: false,
        message: "Pharmacy access is required",
      });
    }

    const pharmacy = await Pharmacy.findOne({
      _id: pharmacyId,
      isActive: true,
    }).lean();

    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: "Pharmacy not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: pharmacy,
    });
  } catch (error: any) {
    console.error("Get my pharmacy error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch pharmacy information",
    });
  }
};

// ======================================================
// UPDATE LOGGED-IN USER'S PHARMACY
// ======================================================

export const updateMyPharmacy = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const pharmacyId = req.user?.pharmacyId;

    if (!pharmacyId) {
      return res.status(403).json({
        success: false,
        message: "Pharmacy access is required",
      });
    }

    const {
      name,
      phone_number,
      email,
      address,
      registration_number,
      kra_pin,
      logo,
      website,
      branding,
    } = req.body;

    const updateData: Record<string, any> = {};

    if (name !== undefined) {
      if (!String(name).trim()) {
        return res.status(400).json({
          success: false,
          message: "Pharmacy name cannot be empty",
        });
      }

      updateData.name = String(name).trim();
    }

    if (phone_number !== undefined) {
      updateData.phone_number = String(phone_number).trim();
    }

    if (email !== undefined) {
      updateData.email = String(email).trim().toLowerCase();
    }

    if (address !== undefined) {
      updateData.address = String(address).trim();
    }

    if (registration_number !== undefined) {
      updateData.registration_number = String(registration_number).trim();
    }

    if (kra_pin !== undefined) {
      updateData.kra_pin = String(kra_pin).trim();
    }

    if (req.file) {
      const forwardedProtocol = String(
        req.headers["x-forwarded-proto"] || req.protocol
      ).split(",")[0].trim();

      const publicApiUrl = String(
        process.env.PUBLIC_API_URL ||
        `${forwardedProtocol}://${req.get("host")}`
      ).replace(/\/+$/, "");

      updateData.logo = `${publicApiUrl}/uploads/pharmacies/${req.file.filename}`;
    } else if (logo !== undefined) {
      updateData.logo = String(logo).trim();
    }

    if (website !== undefined) {
      updateData.website = String(website).trim();
    }

    // Branding
    if (branding !== undefined) {
      if (
        !branding ||
        typeof branding !== "object" ||
        Array.isArray(branding)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid branding information",
        });
      }

      const allowedBrandingFields = [
        "primaryColor",
        "secondaryColor",
        "tagline",
        "favicon",
      ];

      for (const field of allowedBrandingFields) {
        if (branding[field] !== undefined) {
          const value = String(branding[field]).trim();

          if (
            ["primaryColor", "secondaryColor"].includes(field) &&
            !/^#[0-9A-Fa-f]{6}$/.test(value)
          ) {
            return res.status(400).json({
              success: false,
              message: `${field} must be a valid HEX color`,
            });
          }

          updateData[`branding.${field}`] = value;
        }
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid pharmacy information provided",
      });
    }

    const pharmacy = await Pharmacy.findOneAndUpdate(
      {
        _id: pharmacyId,
        isActive: true,
      },
      {
        $set: updateData,
      },
      {
        new: true,
        runValidators: true,
      }
    ).lean();

    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: "Pharmacy not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Pharmacy branding updated successfully",
      data: pharmacy,
    });
  } catch (error: any) {
    console.error("Update pharmacy branding error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update pharmacy branding",
    });
  }
};
