import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Admin } from "../models/Admin.js";
import { Session } from "../models/Session.js";
import {
  createRefreshToken,
  getRefreshExpiryDate,
  hashToken,
  signAccessToken,
} from "../utils/tokens.js";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});

function clientMeta(req: Request) {
  return {
    userAgent: String(req.headers["user-agent"] || ""),
    ipAddress: String(req.ip || req.socket.remoteAddress || ""),
  };
}

async function issueSession(adminId: string, req: Request) {
  const refreshToken = createRefreshToken();
  const tokenHash = hashToken(refreshToken);
  const expiresAt = getRefreshExpiryDate();
  const meta = clientMeta(req);

  await Session.create({
    admin: adminId,
    tokenHash,
    expiresAt,
    userAgent: meta.userAgent,
    ipAddress: meta.ipAddress,
  });

  const accessToken = signAccessToken(adminId);
  return { accessToken, refreshToken, expiresAt };
}

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  const email = parsed.data.email.toLowerCase().trim();
  const admin = await Admin.findOne({ email });
  if (!admin) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  const valid = await bcrypt.compare(parsed.data.password, admin.password);
  if (!valid) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  const tokens = await issueSession(admin._id.toString(), req);

  return res.json({
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    tokenType: "Bearer",
    expiresIn: process.env.ACCESS_TOKEN_TTL || "15m",
    admin: {
      id: admin._id,
      email: admin.email,
      name: admin.name,
    },
  });
}

export async function refresh(req: Request, res: Response) {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Refresh token is required" });
  }

  const tokenHash = hashToken(parsed.data.refreshToken);
  const session = await Session.findOne({ tokenHash });

  if (!session || session.revokedAt) {
    return res.status(401).json({ message: "Invalid session" });
  }

  if (session.expiresAt.getTime() < Date.now()) {
    session.revokedAt = new Date();
    await session.save();
    return res.status(401).json({ message: "Session expired" });
  }

  const admin = await Admin.findById(session.admin);
  if (!admin) {
    session.revokedAt = new Date();
    await session.save();
    return res.status(401).json({ message: "Invalid session" });
  }

  // Rotate refresh token for this session.
  const nextRefreshToken = createRefreshToken();
  session.tokenHash = hashToken(nextRefreshToken);
  session.expiresAt = getRefreshExpiryDate();
  const meta = clientMeta(req);
  session.userAgent = meta.userAgent;
  session.ipAddress = meta.ipAddress;
  await session.save();

  const accessToken = signAccessToken(admin._id.toString());

  return res.json({
    accessToken,
    refreshToken: nextRefreshToken,
    tokenType: "Bearer",
    expiresIn: process.env.ACCESS_TOKEN_TTL || "15m",
    admin: {
      id: admin._id,
      email: admin.email,
      name: admin.name,
    },
  });
}

export async function logout(req: Request, res: Response) {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Refresh token is required" });
  }

  const tokenHash = hashToken(parsed.data.refreshToken);
  const session = await Session.findOne({ tokenHash });
  if (session && !session.revokedAt) {
    session.revokedAt = new Date();
    await session.save();
  }

  return res.json({ message: "Logged out" });
}

export async function me(req: Request, res: Response) {
  const adminId = (req as Request & { adminId?: string }).adminId;
  const admin = await Admin.findById(adminId).select("-password");
  if (!admin) {
    return res.status(404).json({ message: "Admin not found" });
  }
  return res.json({
    admin: {
      id: admin._id,
      email: admin.email,
      name: admin.name,
    },
  });
}
