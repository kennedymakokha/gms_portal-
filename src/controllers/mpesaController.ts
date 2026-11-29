
import axios from "axios";
import { randomUUID } from "crypto";
import { Request, Response } from "express";

// Convert Kenyan phone numbers to 254XXXXXXXXX.
const normalizeKenyanPhone = (phone: string): string => {
    let value = String(phone || "").replace(/[\s-]/g, "");

    if (value.startsWith("+254")) {
        value = value.slice(1);
    } else if (value.startsWith("0")) {
        value = `254${value.slice(1)}`;
    }

    if (!/^254[17]\d{8}$/.test(value)) {
        throw new Error("Enter a valid Kenyan M-PESA phone number.");
    }

    return value;
};

// POST /api/mpesa/stk-push
export const initiateMpesaPayment = async (
    req: Request,
    res: Response
): Promise<Response> => {
    try {
        const {
            phoneNumber,
            amount,
            accountReference,
            description,
        } = req.body;

        if (!phoneNumber || amount === undefined || amount === null) {
            return res.status(400).json({
                success: false,
                message: "Phone number and amount are required.",
            });
        }

        const paymentAmount = Number(amount);

        if (
            !Number.isSafeInteger(paymentAmount) ||
            paymentAmount < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Amount must be a whole number greater than zero.",
            });
        }

        let normalizedPhone: string;

        try {
            normalizedPhone = normalizeKenyanPhone(phoneNumber);
        } catch (error) {
            return res.status(400).json({
                success: false,
                message:
                    error instanceof Error
                        ? error.message
                        : "Invalid phone number.",
            });
        }

        const gatewayUrl = process.env.MPESA_GATEWAY_URL;
        const apiKey = process.env.MPESA_GATEWAY_API_KEY;
        const apiSecret = process.env.MPESA_GATEWAY_API_SECRET;

        if (!gatewayUrl || !apiKey || !apiSecret) {
            console.error(
                "M-PESA Gateway environment variables are missing."
            );

            return res.status(500).json({
                success: false,
                message: "M-PESA payment service is not configured.",
            });
        }

        const reference = String(
            accountReference || `SALE-${Date.now()}`
        )
            .trim()
            .slice(0, 50);

        const endpoint =
            `${gatewayUrl.replace(/\/+$/, "")}` +
            "/api/v1/payments/stk-push";

        const gatewayResponse = await axios.post(
            endpoint,
            {
                phoneNumber: normalizedPhone,
                amount: 1,
                accountReference: "sale",
                description:
                    description || "Pharmacy sale payment",
            },
            {
                headers: {
                    "Content-Type": "application/json",
                    "x-api-key": apiKey,
                    "x-api-secret": apiSecret,
                    "Idempotency-Key": randomUUID(),
                },
                timeout: 30000,
            }
        );

        return res.status(202).json({
            success: true,
            message: "M-PESA payment request submitted.",
            transaction: gatewayResponse.data.transaction,
        });
    } catch (error: unknown | any) {
        
        if (axios.isAxiosError(error)) {
            const gatewayStatus = error.response?.status;

            console.error(
                "M-PESA Gateway request failed:",
                gatewayStatus || error.code || error.message
            );

            return res.status(gatewayStatus || 502).json({
                success: false,
                message:
                    error.response?.data?.message ||
                    "Could not initiate the M-PESA payment. Please try again.",
            });
        }

        console.error(
            "M-PESA payment error:",
            error instanceof Error ? error.message : error
        );

        return res.status(500).json({
            success: false,
            message: "An unexpected error occurred.",
        });
    }
};
