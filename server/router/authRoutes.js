import express from "express";
import {
  forgotPassword,
  getUser,
  login,
  logout,
  register,
  resetPassword,
  updatePassword,
  updateProfile,
} from "../controllers/authController.js";
import { isAuthenticated } from "../middlewares/authMiddleware.js";
import { authLimiter } from "../middlewares/rateLimiters.js";

const router = express.Router();

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.get("/me", isAuthenticated, getUser);
router.get("/logout", logout);
router.post("/password/forgot", authLimiter, forgotPassword);
router.put("/password/reset/:token", authLimiter, resetPassword);
router.put("/password/update", authLimiter, isAuthenticated, updatePassword);
router.put("/profile/update", isAuthenticated, updateProfile);

export default router;
