
import { Router } from "express";

import {
    initiateMpesaPayment,
} from "../controllers/mpesaController";
import { UserRole } from "../models/userModel";
import { authenticate, authorize } from "../middleware/auth";


const router = Router();

router.post(
    "/stk-push",authenticate,
    authorize([UserRole.admin, UserRole.pharmacist]),
    initiateMpesaPayment
);

export default router;
