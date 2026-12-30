// Usage: ADMIN_NAME=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create
import "../config/loadEnv.js";
import bcrypt from "bcrypt";
import database from "../database/db.js";
import { isValidEmail, isValidPassword } from "../utils/validation.js";

const name = (process.env.ADMIN_NAME || "Store Admin").trim();
const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || "";

try {
  if (!isValidEmail(email)) throw new Error("ADMIN_EMAIL must be a valid email address.");
  if (!isValidPassword(password) || password.length < 12) {
    throw new Error("ADMIN_PASSWORD must be at least 12 characters and at most 72 bytes.");
  }
  await database.query(
    "INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, 'Admin')",
    [name, email, await bcrypt.hash(password, 12)]
  );
  console.log(`Admin ${email} created.`);
} catch (error) {
  console.error(error.code === "23505" ? "An account with that email already exists." : error.message);
  process.exitCode = 1;
} finally {
  await database.end();
}
