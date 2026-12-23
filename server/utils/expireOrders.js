import { getStripe } from "./stripe.js";

// Cancels unpaid orders older than `hours`, so abandoned checkouts do not stay open.
export const expireOrders = async (database, hours = 24, log = console.log) => {
  const stripe = getStripe();
  const { rows } = await database.query(
    `SELECT p.order_id, p.payment_intent_id
     FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE p.payment_status = 'Pending' AND o.paid_at IS NULL
       AND p.created_at < NOW() - make_interval(hours => $1)
     ORDER BY p.created_at LIMIT 500`,
    [hours]
  );

  let expired = 0;
  for (const row of rows) {
    try {
      const intent = await stripe.paymentIntents.retrieve(row.payment_intent_id);
      // A payment that went through or is being processed is settled by the webhook.
      if (intent.status === "succeeded" || intent.status === "processing") continue;
      if (intent.status !== "canceled") await stripe.paymentIntents.cancel(row.payment_intent_id);
      await database.query(
        `WITH failed AS (
           UPDATE payments SET payment_status = 'Failed'
           WHERE order_id = $1 AND payment_status = 'Pending' RETURNING order_id
         )
         UPDATE orders SET order_status = 'Cancelled'
         WHERE id IN (SELECT order_id FROM failed) AND paid_at IS NULL`,
        [row.order_id]
      );
      expired += 1;
    } catch (error) {
      log(`Could not expire order ${row.order_id}: ${error.message}`);
    }
  }
  return expired;
};
