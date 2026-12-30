import dotenv from "dotenv";

dotenv.config({ path: process.env.ENV_FILE || new URL("./config.env", import.meta.url), quiet: true });
