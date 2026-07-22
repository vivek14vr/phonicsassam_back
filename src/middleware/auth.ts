import type { Response, NextFunction } from "express";
import { verifyAccessToken } from "../utils/tokens.js";

export type AuthRequest = import("express").Request & {
  adminId?: string;
};

export function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const token = header.slice(7);
    const payload = verifyAccessToken(token);
    req.adminId = payload.adminId;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired access token" });
  }
}
