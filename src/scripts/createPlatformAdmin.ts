
import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User, { UserRole } from "../models/userModel";

dotenv.config();

const createPlatformAdmin = async () => {
  try {
    const mongoUri = process.env.MONGO_URI;

    if (!mongoUri) {
      throw new Error("MONGO_URI is missing from environment variables");
    }

    const username = String(process.env.PLATFORM_ADMIN_USERNAME || "")
      .trim()
      .toLowerCase();

    const password = String(process.env.PLATFORM_ADMIN_PASSWORD || "");

    const name = String(
      process.env.PLATFORM_ADMIN_NAME || "Platform Administrator"
    ).trim();

    const phoneNumber = String(
      process.env.PLATFORM_ADMIN_PHONE || ""
    ).trim();

    const email = String(
      process.env.PLATFORM_ADMIN_EMAIL || ""
    ).trim().toLowerCase();

    if (!username || !password || !phoneNumber) {
      throw new Error(
        "PLATFORM_ADMIN_USERNAME, PLATFORM_ADMIN_PASSWORD and PLATFORM_ADMIN_PHONE are required"
      );
    }

    if (password.length < 12) {
      throw new Error("Platform admin password must be at least 12 characters");
    }

    await mongoose.connect(mongoUri);

    const existing = await User.findOne({
      username,
      isDeleted: { $ne: true },
    });

    if (existing) {
      if (existing.role === UserRole.platform_admin) {
        console.log("Platform administrator already exists.");
        return;
      }

      throw new Error(
        "This username already belongs to another account. Choose another username."
      );
    }

    const user = new User({
      name,
      username,
      phone_number: phoneNumber,
      email: email || undefined,
      password,
      role: UserRole.platform_admin,
      status: "active",
      isDeleted: false,
      deletedAt: null,
    });

    // Model pre-save hook hashes the password.
    await user.save();

    console.log("Platform administrator created successfully.");
    console.log({
      id: user._id.toString(),
      username: user.username,
      role: user.role,
    });
  } catch (error) {
    console.error("Platform admin creation failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

createPlatformAdmin();
