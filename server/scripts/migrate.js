import "../config/loadEnv.js";
import database from "../database/db.js";
import { migrate } from "../utils/migrate.js";

try {
  await migrate(database);
  console.log("Database schema is up to date.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await database.end();
}
