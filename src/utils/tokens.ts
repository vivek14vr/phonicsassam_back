import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

const ACCESS_TTL = process.env.ACCESS_TOKEN_TTL || "15m";
const REFRESH_DAYS = Number(process.env.REFRESH_TOKEN_DAYS || 30);

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createRefreshToken() {
  return randomBytes(48).toString("base64url");
}

export function getRefreshExpiryDate() {
  const expires = new Date();
  expires.setDate(expires.getDate() + (Number.isFinite(REFRESH_DAYS) ? REFRESH_DAYS : 30));
  return expires;
}

export function signAccessToken(adminId: string) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is required");

  return jwt.sign(
    { adminId, type: "access" },
    secret,
    { expiresIn: ACCESS_TTL as jwt.SignOptions["expiresIn"] }
  );
}

export function verifyAccessToken(token: string) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is required");

  const payload = jwt.verify(token, secret) as {
    adminId: string;
    type?: string;
  };

  if (payload.type && payload.type !== "access") {
    throw new Error("Invalid access token");
  }

  return payload;
}
