import dotenv from "dotenv";

dotenv.config();

const PORT = process.env.PORT || 5050;
const MANAGER_EMAIL = process.env.MANAGER_EMAIL || "";
const MANAGER_PASSWORD = process.env.MANAGER_PASSWORD || "";
const DATABASE_URL = process.env.DATABASE_URL || "";
const NODE_ENV = process.env.NODE_ENV || "development";
// Allowed browser origin for CORS. Required in production (an unset value would
// silently misconfigure CORS); local development falls back to the Next dev server.
const CLIENT_URL =
  process.env.CLIENT_URL || (NODE_ENV === "production" ? "" : "http://localhost:3000");
if (NODE_ENV === "production" && !CLIENT_URL)
  throw new Error("CLIENT_URL must be set when NODE_ENV=production");
const JWT_ACCESS_SECRET_KEY = process.env.JWT_ACCESS_SECRET_KEY || "";
const JWT_ACCESS_EXPIRE_TIME = process.env.JWT_ACCESS_EXPIRE_TIME || "";
const CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY;
const CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET;
// How many days back a MANAGER may log a past visit for a rep.
// Unset / empty / invalid / <= 0 means "unlimited". Does not affect reps.
const parsedMaxBackdateDays = Number.parseInt(
  process.env.MAX_BACKDATE_DAYS ?? "",
  10,
);
const MAX_BACKDATE_DAYS =
  Number.isInteger(parsedMaxBackdateDays) && parsedMaxBackdateDays > 0
    ? parsedMaxBackdateDays
    : null;

// Most doctors one coaching session can cover (mirrored in goldFront coaching constants).
const MAX_COACHING_DOCTORS = 10;

export {
  MAX_COACHING_DOCTORS,
  PORT,
  CLIENT_URL,
  MANAGER_EMAIL,
  MANAGER_PASSWORD,
  DATABASE_URL,
  NODE_ENV,
  JWT_ACCESS_SECRET_KEY,
  JWT_ACCESS_EXPIRE_TIME,
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
  MAX_BACKDATE_DAYS,
};
