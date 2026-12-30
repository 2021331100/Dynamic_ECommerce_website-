import { getStripe } from "./stripe.js";

export async function generatePaymentIntent(orderId, totalPrice) {
  try {
    const multiplier = Number(process.env.STRIPE_AMOUNT_MULTIPLIER || 1);
    if (!Number.isFinite(multiplier) || multiplier <= 0) {
      throw new Error("STRIPE_AMOUNT_MULTIPLIER must be a positive number.");
    }
    const amount = Math.round(Number(totalPrice) * multiplier * 100);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error("Payment amount must be a positive valid amount.");
    }

    // No default: catalogue prices are in BDT, and guessing "usd" would charge 5,000 dollars for 5,000 taka.
    const currency = (process.env.STRIPE_CURRENCY || "").toLowerCase();
    if (!/^[a-z]{3}$/.test(currency)) throw new Error("STRIPE_CURRENCY must be a three-letter currency code.");

    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency,
      metadata: { orderId: String(orderId) },
    });

    return {
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
    };
  } catch (error) {
    console.error("Payment intent creation failed:", error.message);
    return { success: false, message: "Payment could not be initialized." };
  }
}
