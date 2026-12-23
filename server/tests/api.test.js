// Runs against a real PostgreSQL database that it wipes first, so it only accepts one named "...test...".
import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";

const testUrl = process.env.TEST_DATABASE_URL;
const options = { skip: testUrl ? false : "TEST_DATABASE_URL is not set" };

test("store API", options, async (t) => {
  assert.match(new URL(testUrl).pathname, /test/, 'TEST_DATABASE_URL must name a database containing "test".');
  Object.assign(process.env, {
    DATABASE_URL: testUrl,
    DB_SSL: "false",
    NODE_ENV: "test",
    JWT_SECRET_KEY: "test-only-secret-that-is-long-enough-123456",
    FRONTEND_URL: "http://localhost:5173",
    DASHBOARD_URL: "http://localhost:5174",
    STRIPE_SECRET_KEY: "sk_test_unused",
    STRIPE_WEBHOOK_SECRET: "whsec_test",
    STRIPE_CURRENCY: "bdt",
    STRIPE_AMOUNT_MULTIPLIER: "1",
    AUTH_RATE_LIMIT_MAX: "12",
  });
  delete process.env.GEMINI_API_KEY;

  const { default: database } = await import("../database/db.js");
  const { default: app } = await import("../app.js");
  const { migrate } = await import("../utils/migrate.js");
  const { setStripe } = await import("../utils/stripe.js");
  const { expireOrders } = await import("../utils/expireOrders.js");

  const calls = { created: [], refunds: [], cancelled: [] };
  const realStripe = new Stripe("sk_test_unused");
  setStripe({
    webhooks: realStripe.webhooks,
    paymentIntents: {
      create: async (params) => {
        const id = `pi_${calls.created.length + 1}`;
        calls.created.push({ id, ...params });
        return { id, client_secret: `${id}_secret` };
      },
      retrieve: async (id) => ({ id, status: "requires_payment_method" }),
      cancel: async (id) => calls.cancelled.push(id),
    },
    refunds: { create: async (params) => calls.refunds.push(params) },
  });

  await database.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await migrate(database, () => {});
  await migrate(database, () => assert.fail("a second run must apply nothing"));

  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.close(); await database.end(); });

  const call = async (path, { method = "GET", body, cookie, headers = {} } = {}) => {
    const response = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: response.status, body: json, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  };
  const webhook = async (type, id) => {
    const payload = JSON.stringify({ id: "evt_1", object: "event", type, data: { object: { id } } });
    const signature = realStripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_test" });
    return (await fetch(`${base}/api/v1/payment/webhook`, {
      method: "POST", headers: { "Content-Type": "application/json", "stripe-signature": signature }, body: payload,
    })).status;
  };
  const shipping = { full_name: "Test Buyer", state: "Sylhet", city: "Sylhet", country: "Bangladesh", address: "Road 1", pincode: "3100", phone: "01700000000" };
  const order = (cookie, id, quantity) =>
    call("/order/new", { method: "POST", cookie, body: { ...shipping, orderedItems: [{ product: { id }, quantity }] } });
  const stockOf = async (id) => (await database.query("SELECT stock FROM products WHERE id = $1", [id])).rows[0].stock;

  let buyer, admin, product;

  await t.test("accounts: validation, no private fields, admin routes closed to users", async () => {
    assert.equal((await call("/auth/login", { method: "POST" })).status, 400);
    assert.equal((await call("/auth/register", { method: "POST", body: { name: "Buyer", email: "nope", password: "password1" } })).status, 400);
    assert.equal((await call("/auth/register", { method: "POST", body: { name: "Buyer", email: "b@example.com", password: ["x"] } })).status, 400);
    const registered = await call("/auth/register", { method: "POST", body: { name: "Buyer", email: "Buyer@Example.com", password: "password1" } });
    assert.equal(registered.status, 201);
    assert.equal(registered.body.user.email, "buyer@example.com");
    assert.equal(registered.body.user.password, undefined);
    buyer = registered.cookie;
    const second = await call("/auth/register", { method: "POST", body: { name: "Admin", email: "admin@example.com", password: "password1" } });
    await database.query("UPDATE users SET role = 'Admin' WHERE email = 'admin@example.com'");
    admin = second.cookie;
    assert.equal((await call("/admin/getallusers", { cookie: buyer })).status, 403);
    const users = await call("/admin/getallusers", { cookie: admin });
    assert.equal(users.body.users.length, 1);
    for (const field of ["password", "reset_password_token", "reset_password_expire"]) assert.ok(!(field in users.body.users[0]));
  });

  await t.test("requests from other origins are refused", async () => {
    assert.equal((await call("/product", { headers: { Origin: "https://evil.example" } })).status, 403);
  });

  await t.test("products: zero stock allowed, bad input refused, odd filters do not crash", async () => {
    const body = { name: "Lamp", description: "A desk lamp", category: "Home", price: 1000, stock: 0 };
    assert.equal((await call("/product/admin/create", { method: "POST", cookie: admin, body })).status, 201);
    assert.equal((await call("/product/admin/create", { method: "POST", cookie: admin, body: { ...body, stock: -1 } })).status, 400);
    product = (await call("/product/admin/create", { method: "POST", cookie: admin, body: { ...body, name: "Chair", stock: 5 } })).body.product;
    for (const query of ["?price=1&price=2", "?price=a-b", "?ratings=x", "?page=-4", "?search=%25&category=Home&availability=in-stock", "?price=0-5000&ratings=0"]) {
      assert.equal((await call(`/product${query}`)).status, 200, query);
    }
    assert.equal((await call("/product/singleProduct/not-an-id")).status, 400);
    assert.equal((await call("/product/singleProduct/00000000-0000-4000-8000-000000000000")).status, 404);
  });

  await t.test("order: charged in BDT, tax stored as an amount, stock taken once after payment", async () => {
    const placed = await order(buyer, product.id, 2);
    assert.equal(placed.status, 201);
    assert.equal(placed.body.total_price, 2560); // 2000 + 18% tax + 200 shipping
    assert.deepEqual([calls.created[0].amount, calls.created[0].currency], [256000, "bdt"]);
    const { rows } = await database.query("SELECT tax_price FROM orders WHERE id = $1", [placed.body.orderId]);
    assert.equal(Number(rows[0].tax_price), 360);
    assert.equal(await stockOf(product.id), 5);

    assert.equal(await webhook("payment_intent.succeeded", "pi_1"), 200);
    assert.equal(await webhook("payment_intent.succeeded", "pi_1"), 200);
    assert.equal(await stockOf(product.id), 3);
    assert.equal((await call("/order/orders/me", { cookie: buyer })).body.myOrders.length, 1);
    assert.equal((await call(`/order/${placed.body.orderId}`, { cookie: admin })).status, 404);
  });

  await t.test("unsigned webhooks are refused and unknown payments do not leak a transaction", async () => {
    const unsigned = await fetch(`${base}/api/v1/payment/webhook`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(unsigned.status, 400);
    for (let i = 0; i < 12; i += 1) assert.equal(await webhook("payment_intent.succeeded", "pi_unknown"), 500);
    const { rows } = await database.query("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state LIKE 'idle in transaction%'");
    assert.equal(rows[0].n, 0);
  });

  await t.test("a payment for sold-out stock is refunded and the order cancelled", async () => {
    const first = await order(buyer, product.id, 3);
    const second = await order(buyer, product.id, 3);
    assert.deepEqual([first.status, second.status], [201, 201]);
    assert.equal(await webhook("payment_intent.succeeded", "pi_2"), 200);
    assert.equal(await webhook("payment_intent.succeeded", "pi_3"), 200);
    assert.equal(await stockOf(product.id), 0);
    assert.deepEqual(calls.refunds, [{ payment_intent: "pi_3" }]);
    const { rows } = await database.query("SELECT order_status, paid_at FROM orders WHERE id = $1", [second.body.orderId]);
    assert.deepEqual(rows[0], { order_status: "Cancelled", paid_at: null });
  });

  await t.test("reviews: one per buyer", async () => {
    const path = `/product/post-new/review/${product.id}`;
    assert.equal((await call(path, { method: "PUT", cookie: admin, body: { rating: 5, comment: "Hi" } })).status, 403);
    assert.equal((await call(path, { method: "PUT", cookie: buyer, body: { rating: 9, comment: "Hi" } })).status, 400);
    await call(path, { method: "PUT", cookie: buyer, body: { rating: 5, comment: "Great" } });
    const again = await call(path, { method: "PUT", cookie: buyer, body: { rating: 3, comment: "Fine" } });
    assert.equal(Number(again.body.product.ratings), 3);
    assert.equal((await call(`/product/delete/review/${product.id}`, { method: "DELETE", cookie: buyer })).status, 200);
  });

  await t.test("deleting records keeps order history", async () => {
    const buyerId = (await call("/auth/me", { cookie: buyer })).body.user.id;
    assert.equal((await call(`/admin/delete/${buyerId}`, { method: "DELETE", cookie: admin })).status, 409);
    assert.equal((await call(`/product/admin/delete/${product.id}`, { method: "DELETE", cookie: admin })).status, 200);
    const mine = (await call("/order/orders/me", { cookie: buyer })).body.myOrders;
    assert.equal(mine.length, 2);
    assert.equal(mine[0].order_items[0].title, "Chair");
  });

  await t.test("abandoned orders expire", async () => {
    const lamp = (await database.query("UPDATE products SET stock = 4 RETURNING id")).rows[0].id;
    const abandoned = await order(buyer, lamp, 1);
    assert.equal(await expireOrders(database, 24), 0);
    await database.query("UPDATE payments SET created_at = NOW() - INTERVAL '2 days' WHERE order_id = $1", [abandoned.body.orderId]);
    assert.equal(await expireOrders(database, 24), 1);
    assert.deepEqual(calls.cancelled, ["pi_4"]);
  });

  await t.test("AI search works without a key, and dashboard stats load", async () => {
    const found = await call("/product/ai-search", { method: "POST", cookie: buyer, body: { userPrompt: "a lamp for my desk" } });
    assert.equal(found.body.products[0].name, "Lamp");
    assert.equal((await call("/admin/fetch/dashboard-stats", { cookie: admin })).body.totalRevenueAllTime, 2560 + 3740);
  });

  await t.test("changing a password ends other sessions", async () => {
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const changed = await call("/auth/password/update", { method: "PUT", cookie: buyer, body: { currentPassword: "password1", newPassword: "password2", confirmNewPassword: "password2" } });
    assert.equal(changed.status, 200);
    assert.equal((await call("/auth/me", { cookie: buyer })).status, 401);
    assert.equal((await call("/auth/me", { cookie: changed.cookie })).status, 200);
  });

  await t.test("repeated login attempts are limited", async () => {
    let status;
    for (let i = 0; i < 12; i += 1) {
      status = (await call("/auth/login", { method: "POST", body: { email: "x@example.com", password: "wrong-pass" } })).status;
    }
    assert.equal(status, 429);
  });
});
