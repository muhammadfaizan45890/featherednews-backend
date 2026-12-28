import "dotenv/config";

import express from "express";
import cors from "cors";
import passport from "passport";
import path from "path";
import { fileURLToPath } from "url";

import connectDB from "./database/db.js";

import userRoute from "./routes/userRoute.js";
import authRoute from "./routes/authRoute.js";
import adminRoute from "./routes/adminRoute.js";
import postRoutes from "./routes/postRoutes.js";
import commentRoutes from "./routes/commentRoutes.js";
import commentActionsRoutes from "./routes/commentActionsRoutes.js";
import heroRoutes from "./routes/heroRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import advertiseRoutes from "./routes/advertiseRoutes.js";
import featuredRoutes from "./routes/featuredRoutes.js";
import audioRoutes from "./routes/audioRoutes.js";
import adRoutes from "./routes/adRoutes.js";

// Passport Google Strategy
import "./config/passport.js";

// ------------------------------------------------------------
// 1. Setup __dirname for ES Modules
// ------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ------------------------------------------------------------
// 2. Create Express App
// ------------------------------------------------------------

const app = express();

const PORT = process.env.PORT || 5000;

// ------------------------------------------------------------
// 3. Allowed Frontend URLs
// ------------------------------------------------------------

const allowedOrigins = [
  "https://featherednews.vercel.app",
  "http://localhost:5173",
];

// Add CLIENT_URL from Railway environment if it exists
if (process.env.CLIENT_URL) {
  allowedOrigins.push(process.env.CLIENT_URL);
}

// Remove duplicates
const uniqueOrigins = [...new Set(allowedOrigins)];

// ------------------------------------------------------------
// 4. CORS
// ------------------------------------------------------------

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests without an origin
      // Example: Postman, server-to-server requests
      if (!origin) {
        return callback(null, true);
      }

      if (uniqueOrigins.includes(origin)) {
        return callback(null, true);
      }

      console.log("❌ CORS blocked:", origin);

      return callback(
        new Error(`CORS policy: Origin ${origin} is not allowed`)
      );
    },

    credentials: true,

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
  })
);

// ------------------------------------------------------------
// 5. Body Parsers
// ------------------------------------------------------------

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ------------------------------------------------------------
// 6. Passport
// ------------------------------------------------------------

app.use(passport.initialize());

// ------------------------------------------------------------
// 7. Static Files
// ------------------------------------------------------------

app.use(
  "/uploads",
  express.static(path.join(__dirname, "uploads"))
);

app.use(
  "/upload",
  express.static(path.join(__dirname, "upload"))
);

app.use(
  "/files",
  express.static(path.join(__dirname, "public/files"))
);

// ------------------------------------------------------------
// 8. Routes
// ------------------------------------------------------------

// Authentication
app.use("/auth", authRoute);

// Users
app.use("/user", userRoute);

// Admin
app.use("/admin", adminRoute);

// Posts
app.use("/api/posts", postRoutes);

// Comments
app.use(
  "/api/posts/:postId/comments",
  commentRoutes
);

// Comment actions
app.use(
  "/api/comments",
  commentActionsRoutes
);

// Hero
app.use("/api/hero", heroRoutes);

// Contact
app.use("/api/contact", contactRoutes);

// Advertise
app.use("/api/advertise", advertiseRoutes);

// Featured
app.use("/api/featured", featuredRoutes);

// Audio
app.use("/api/audio", audioRoutes);

// Ad content (banners)
app.use("/api/ads", adRoutes);

// ------------------------------------------------------------
// 9. Health Check
// ------------------------------------------------------------

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    status: "ok",
    message: "Feathered News API is running",
  });
});

// ------------------------------------------------------------
// 10. 404 Handler
// ------------------------------------------------------------

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
  });
});

// ------------------------------------------------------------
// 11. Global Error Handler
// ------------------------------------------------------------

app.use((err, req, res, next) => {
  console.error("❌ Unhandled Error:", err);

  // CORS error
  if (err.message?.startsWith("CORS policy")) {
    return res.status(403).json({
      success: false,
      message: err.message,
    });
  }

  // Multer error (file too large, wrong field, etc.)
  if (err.name === "MulterError") {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }

  // Cloudinary errors
  if (err.http_code || err.name === "CloudinaryError") {
    return res.status(400).json({
      success: false,
      message: err.message || "Image upload failed",
    });
  }

  // Mongoose validation error
  if (err.name === "ValidationError") {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: messages.join(", "),
    });
  }

  // General error
  return res.status(500).json({
    success: false,
    message:
      process.env.NODE_ENV === "production"
        ? "Internal server error"
        : err.message,
  });
});

// ------------------------------------------------------------
// 12. Start Server
// ------------------------------------------------------------

const startServer = async () => {
  try {
    // Connect MongoDB
    await connectDB();

    console.log("✅ Database connected");

    console.log(
      `🌐 CLIENT_URL: ${
        process.env.CLIENT_URL || "Not configured"
      }`
    );

    console.log(
      `🔑 Google Client ID: ${
        process.env.GOOGLE_CLIENT_ID
          ? "Loaded ✅"
          : "Missing ❌"
      }`
    );

    console.log(
      `🔐 Google Client Secret: ${
        process.env.GOOGLE_CLIENT_SECRET
          ? "Loaded ✅"
          : "Missing ❌"
      }`
    );

    console.log(
      `↩️ Google Callback URL: ${
        process.env.GOOGLE_CALLBACK_URL ||
        "Not configured"
      }`
    );

    // Cloudinary config check
    console.log(
      `☁️ Cloudinary Cloud Name: ${
        process.env.CLOUDINARY_CLOUD_NAME
          ? "Loaded ✅"
          : "Missing ❌"
      }`
    );
    console.log(
      `☁️ Cloudinary API Key: ${
        process.env.CLOUDINARY_API_KEY
          ? "Loaded ✅"
          : "Missing ❌"
      }`
    );
    console.log(
      `☁️ Cloudinary API Secret: ${
        process.env.CLOUDINARY_API_SECRET
          ? "Loaded ✅"
          : "Missing ❌"
      }`
    );

    app.listen(PORT, () => {
      console.log(
        `🚀 Server running on port ${PORT}`
      );
    });
  } catch (error) {
    console.error(
      "❌ Failed to start server:",
      error
    );

    process.exit(1);
  }
};

startServer();
