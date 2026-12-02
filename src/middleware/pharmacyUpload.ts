import multer from "multer";
import path from "path";
import fs from "fs";
import { randomBytes } from "crypto";

const uploadDirectory = path.resolve(
  process.cwd(),
  "public",
  "uploads",
  "pharmacies"
);

fs.mkdirSync(uploadDirectory, { recursive: true });

const mimeExtensions: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, uploadDirectory);
  },

  filename: (_req, file, callback) => {
    const extension = mimeExtensions[file.mimetype];

    callback(
      null,
      `pharmacy-${Date.now()}-${randomBytes(8).toString("hex")}${extension}`
    );
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!mimeExtensions[file.mimetype]) {
      return callback(
        new Error("Only JPEG, PNG and WebP pharmacy logos are allowed.")
      );
    }

    callback(null, true);
  },
});

export const uploadPharmacyLogo = upload.single("logo");
