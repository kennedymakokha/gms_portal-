
import { Router } from "express";

import {
  getPharmacys,
  getPharmacyById,
  createPharmacy,
  registerPharmacy,
  updatePharmacy,
  harddeletePharmacy,
  deletePharmacy,
  getMyPharmacy,
  updateMyPharmacy,
} from "../controllers/pharmacyController";

import {
  authenticate,
  authorize,
  requirePlatformAdmin,
} from "../middleware/auth";

import { UserRole } from "../models/userModel";
import { uploadPharmacyLogo } from "../middleware/pharmacyUpload";

const router = Router();

// ==================================================
// TENANT PHARMACY ROUTES
// ==================================================

router.get(
  "/my-pharmacy",
  authenticate,
  getMyPharmacy
);

router.put(
  "/my-pharmacy",
  authenticate,
  authorize([UserRole.admin]),
  uploadPharmacyLogo,
  updateMyPharmacy
);

// ==================================================
// PLATFORM ADMIN ROUTES
// ==================================================

// Register pharmacy + main branch + first administrator
router.post(
  "/register",
  authenticate,
  requirePlatformAdmin,
  uploadPharmacyLogo,
  registerPharmacy
);

// List pharmacies
router.get(
  "/",
  authenticate,
  requirePlatformAdmin,
  getPharmacys
);

// Pharmacy details by UUID
router.get(
  "/:_id",
  authenticate,
  requirePlatformAdmin,
  getPharmacyById
);

// Legacy pharmacy creation
router.post(
  "/",
  authenticate,
  requirePlatformAdmin,
  createPharmacy
);

// Update pharmacy by UUID
router.put(
  "/:uuid",
  authenticate,
  requirePlatformAdmin,
  updatePharmacy
);

// Deactivate pharmacy
router.patch(
  "/:id/deactivate",
  authenticate,
  requirePlatformAdmin,
  deletePharmacy
);

// Permanently delete pharmacy
router.delete(
  "/:id",
  authenticate,
  requirePlatformAdmin,
  harddeletePharmacy
);

export default router;
