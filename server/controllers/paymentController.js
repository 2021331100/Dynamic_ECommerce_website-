import database from "../database/db.js";
import { getStripe } from "../utils/stripe.js";

// Marks the order paid and takes the stock in one transaction.
// Returns "fulfilled", "duplicate" or "out-of-stock".
const fulfilOrder = async (intentId) => {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT p.order_id, p.payment_status
       FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE p.payment_intent_id = $1
       FOR UPDATE OF p, o`,
      [intentId]
    );
    if (!rows[0]) throw new Error("Payment record is not available yet.");
    if (rows[0].payment_status !== "Pending") {
      await client.query("COMMIT");
      return "duplicate";
    }

    // Sorted by product so that concurrent webhooks lock rows in the same order.
    const { rows: items } = await client.query(
      `SELECT product_id, SUM(quantity)::int AS quantity
       FROM order_items WHERE order_id = $1
       GROUP BY product_id ORDER BY product_id`,
      [rows[0].order_id]
    );
    let available = items.length > 0;
    for (const item of items) {
      const updated = await client.query(
        "UPDATE products SET stock = stock - $1 WHERE id = $2 AND stock >= $1",
        [item.quantity, item.product_id]
      );
      if (updated.rowCount !== 1) {
        available = false;
        break;
      }
    }
    if (!available) {
      await client.query("ROLLBACK");
      return "out-of-stock";
    }

    await client.query("UPDATE payments SET payment_status = 'Paid' WHERE payment_intent_id = $1", [intentId]);
    await client.query("UPDATE orders SET paid_at = NOW() WHERE id = $1", [rows[0].order_id]);
    await client.query("COMMIT");
    return "fulfilled";
  } catch (error) {
    // Never return a connection to the pool with an open transaction.
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

const cancelUnpaidOrder = (intentId) =>
  database.query(
    `WITH failed AS (
       UPDATE payments SET payment_status = 'Failed'
       WHERE payment_intent_id = $1 AND payment_status = 'Pending' RETURNING order_id
     )
     UPDATE orders SET order_status = 'Cancelled'
     WHERE id IN (SELECT order_id FROM failed) AND paid_at IS NULL`,
    [intentId]
  );

export const paymentWebhook = async (req, res) => {
  let event;
  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error("Stripe webhook signature verification failed:", error.message);
    return res.status(400).send("Invalid webhook signature.");
  }

  try {
    const intent = event.data.object;
    if (event.type === "payment_intent.succeeded") {
      if ((await fulfilOrder(intent.id)) === "out-of-stock") {
        // The money was taken but the order cannot be filled, so give it back.
        // If the refund fails, the order stays Pending and Stripe retries the webhook.
        await getStripe().refunds.create(
          { payment_intent: intent.id },
          { idempotencyKey: `stock-refund-${intent.id}` }
        );
        await cancelUnpaidOrder(intent.id);
      }
    } else if (event.type === "payment_intent.canceled") {
      await cancelUnpaidOrder(intent.id);
    }
    // payment_intent.payment_failed needs no change: the customer may try another card.
    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing failed:", error.message);
    // A non-2xx response tells Stripe to retry.
    return res.status(500).json({ received: false });
  }
};
