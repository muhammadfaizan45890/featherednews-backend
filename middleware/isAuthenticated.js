import jwt from "jsonwebtoken";
import { User } from "../models/userModel.js";

// ================================
//        AUTHENTICATION
// ================================
export const isAuthenticated = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Access token is missing or invalid",
      });
    }

    const token = authHeader.split(" ")[1];

    console.log(
      "🔍 AUTH → SECRET_KEY prefix:",
      process.env.SECRET_KEY?.slice(0, 8),
      "| token prefix:",
      token?.slice(0, 20)
    );

    if (!process.env.SECRET_KEY) {
      console.error("❌ SECRET_KEY is missing from .env!");
    }

    const decoded = jwt.verify(token, process.env.SECRET_KEY);
    const user = await User.findById(decoded.id).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    req.user = user;
    req.userId = user._id;

    next();
  } catch (error) {
    console.error("🔥 AUTH FAILED:", {
      name: error.name,
      message: error.message,
      secretLoaded: !!process.env.SECRET_KEY,
      secretPrefix: process.env.SECRET_KEY?.slice(0, 8),
      tokenLength: req.headers.authorization?.split(" ")[1]?.length,
      tokenPrefix: req.headers.authorization?.split(" ")[1]?.slice(0, 20),
    });

    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Access token has expired",
      });
    }

    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({
        success: false,
        message: "Invalid access token",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ================================
//        ADMIN AUTHORIZATION
// ================================
export const isAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  console.log(
    "👮 isAdmin check → role:",
    req.user.role,
    "| userId:",
    req.user._id
  );

  if (req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Access denied. Admin privileges required.",
    });
  }

  next();
};
