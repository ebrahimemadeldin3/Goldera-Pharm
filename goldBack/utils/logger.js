import { NODE_ENV } from "../config/index.js";

/**
 * Log an error without dumping the whole object (Prisma errors can carry
 * query details and request data). Development: message + stack.
 * Anywhere else: name, code and message only.
 */
export function logError(errorOrLabel, maybeError) {
  const label = typeof errorOrLabel === "string" ? errorOrLabel : "";
  const err = typeof errorOrLabel === "string" ? maybeError : errorOrLabel;
  const prefix = label ? `${label}: ` : "";
  if (!err || typeof err !== "object") {
    console.error(`${prefix}${String(err ?? "Unknown error")}`);
    return;
  }
  if (NODE_ENV === "development")
    console.error(`${prefix}${err.message}`, err.stack ? `\n${err.stack}` : "");
  else
    console.error(
      `${prefix}${err.name ?? "Error"}${err.code ? ` [${err.code}]` : ""}: ${err.message}`,
    );
}
