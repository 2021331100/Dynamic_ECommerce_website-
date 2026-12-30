// Run on a schedule (for example hourly): npm run orders:expire
import "../config/loadEnv.js";
import database from "../database/db.js";
import { expireOrders } from "../utils/expireOrders.js";

try {
  const hours = Number(process.env.ORDER_EXPIRY_HOURS || 24);
  if (!Number.isInteger(hours) || hours < 1) throw new Error("ORDER_EXPIRY_HOURS must be a whole number of at least 1.");
  console.log(`Expired ${await expireOrders(database, hours)} unpaid orders.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await database.end();
}
