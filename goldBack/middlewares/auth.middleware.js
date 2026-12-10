import JWT from "jsonwebtoken";
import { prisma } from "../config/db.js";
import { JWT_ACCESS_SECRET_KEY } from "../config/index.js";
import { ApiError } from "../utils/apiError.js";
import { logError } from "../utils/logger.js";
import {
  getVacationStatus,
  isRouteAllowedOnVacation,
  onVacationError,
} from "../utils/vacation.js";

const guard = async (req, res, next) => {
  // 1) Check if token exists in request
  let token = null;

  if (req.cookies && req.cookies.accessToken) {
    token = req.cookies.accessToken;
  } else if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer ")
  ) {
    token = req.headers.authorization.split(" ")[1];
  }

  // 2) If no token is found, return an error
  if (!token) {
    return next(new ApiError("Not authenticated to perform this action.", 401));
  }

  // 3) Verify the token. Only a bad/expired token is a 401.
  let decoded;
  try {
    decoded = JWT.verify(token, JWT_ACCESS_SECRET_KEY);
  } catch {
    return next(
      new ApiError(
        "Something went wrong with access token, please log in again.",
        401,
      ),
    );
  }

  try {
    // 4) Find the user based on decoded token
    const loggedUser = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        supervisorId: true,
        managerId: true,
        dateOfBirth: true,
        dateOfRecruitment: true,
        lastLogin: true,
        isActive: true,
      },
    });

    if (!loggedUser) {
      return next(
        new ApiError("Your session is no longer valid, please log in again.", 401),
      );
    }

    if (loggedUser.isActive === false) {
      return next(
        new ApiError("Account is deactivated", 403, {
          code: "ACCOUNT_DEACTIVATED",
        }),
      );
    }

    // 5) Attach the user to the request object for future middleware or routes
    req.user = loggedUser;

    // 5b) Vacation lock: a medical rep on vacation may only use the allow-list
    //     in utils/vacation.js. Enforced here so it covers every route.
    if (loggedUser.role === "MEDICAL_REP") {
      req.vacation = await getVacationStatus(loggedUser.id);
      if (
        req.vacation.onVacation &&
        !isRouteAllowedOnVacation(req.method, req.originalUrl)
      ) {
        return next(onVacationError(req.vacation));
      }
    }

    // 6) Continue to the next middleware or route handler
    next();
  } catch (error) {
    // Database or other unexpected failure: not an authentication problem.
    logError("Auth guard", error);
    return next(error);
  }
};

const allowedTo =
  (...roles) =>
  async (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(
        new ApiError(
          "Access Denied - You are not authorized to perform this action",
          403
        )
      );
    }

    next();
  };

export { guard, allowedTo };
