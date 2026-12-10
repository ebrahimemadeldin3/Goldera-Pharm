import bcrypt from "bcrypt";
import { prisma } from "../config/db.js";
import { generateAccessToken } from "../utils/jwtToken.js";
import { ApiError } from "../utils/apiError.js";

const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

// Login
const login = async (req, res, next) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;

  if (!email || typeof password !== "string" || !password) {
    return next(new ApiError("Email and password are required", 400));
  }

  // find the user by email
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user || !(await bcrypt.compare(password, user.password))) {
    return next(new ApiError("Invalid email or password", 401));
  }

  if (user.isActive === false) {
    return next(
      new ApiError("Account is deactivated", 403, { code: "ACCOUNT_DEACTIVATED" }),
    );
  }

  const { password: _password, ...safeUser } = user;

  // generate JWT
  const accessToken = generateAccessToken(user.id, user.role);

  // update lastLogin
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLogin: new Date().toISOString() },
  });

  res.status(200).json({
    status: "success",
    message: "User logged in successfully",
    data: safeUser,
    token: accessToken,
  });
};

export { login };
