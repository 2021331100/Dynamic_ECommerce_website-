import test from "node:test";
import assert from "node:assert/strict";
import { generatePaymentIntent } from "../utils/generatePaymentIntent.js";

test("payment intent creation fails safely when Stripe secret is missing", async () => {
  const original = process.env.STRIPE_SECRET_KEY;
  const originalCurrency = process.env.STRIPE_CURRENCY;
  delete process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_CURRENCY = "bdt";
  try {
    const result = await generatePaymentIntent("test-order", 100);
    assert.equal(result.success, false);
    assert.equal(result.clientSecret, undefined);
  } finally {
    if (originalCurrency === undefined) delete process.env.STRIPE_CURRENCY;
    else process.env.STRIPE_CURRENCY = originalCurrency;
    if (original === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = original;
  }
});
