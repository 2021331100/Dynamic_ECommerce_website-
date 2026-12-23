import Stripe from "stripe";

let client;

export const getStripe = () => {
  if (!client) {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not configured.");
    client = new Stripe(process.env.STRIPE_SECRET_KEY, { timeout: 20_000, maxNetworkRetries: 2 });
  }
  return client;
};

// Tests replace the client so that they never call Stripe.
export const setStripe = (replacement) => {
  client = replacement;
};
