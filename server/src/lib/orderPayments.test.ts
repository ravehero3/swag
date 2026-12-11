import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createReservedPayment,
  getExistingPaymentAction,
  isGoPayPaymentForOrder,
  isRetryOwner,
  type PaymentCreationReservation,
} from "./orderPayments.js";

test("retry authorization requires an authenticated matching owner", () => {
  assert.equal(isRetryOwner(12, 12), true);
  assert.equal(isRetryOwner(null, null), false);
  assert.equal(isRetryOwner(12, null), false);
  assert.equal(isRetryOwner(12, 13), false);
});

test("notification rejects arbitrary payment IDs and mismatched order metadata", () => {
  const order = { id: 12, total: "24.50", gopay_payment_order_number: "12-r1234-abcd" };
  const status = {
    id: 987,
    state: "PAID",
    order_number: "12-r1234-abcd",
    amount: 2450,
    currency: "CZK",
    target: { goid: 456 },
  };

  assert.equal(isGoPayPaymentForOrder(order, 987, status, 456), true);
  assert.equal(isGoPayPaymentForOrder(order, 986, status, 456), false);
  assert.equal(isGoPayPaymentForOrder(order, 987, { ...status, order_number: "13" }, 456), false);
  assert.equal(isGoPayPaymentForOrder(order, 987, { ...status, amount: 2451 }, 456), false);
  assert.equal(isGoPayPaymentForOrder(order, 987, { ...status, currency: "EUR" }, 456), false);
  assert.equal(isGoPayPaymentForOrder(order, 987, status, 457), false);
});

test("active payments are reused; only canceled or timed-out payments can be replaced", () => {
  assert.equal(getExistingPaymentAction("PAID"), "paid");
  assert.equal(getExistingPaymentAction("CREATED"), "reuse");
  assert.equal(getExistingPaymentAction("PAYMENT_METHOD_CHOSEN"), "reuse");
  assert.equal(getExistingPaymentAction("AUTHORIZED"), "reuse");
  assert.equal(getExistingPaymentAction("CANCELED"), "retry");
  assert.equal(getExistingPaymentAction("TIMEOUTED"), "retry");
  assert.equal(getExistingPaymentAction("REFUNDED"), "reject");
  assert.equal(getExistingPaymentAction("UNKNOWN"), "reject");
});

test("concurrent payment creation admits one provider call", async () => {
  let token: string | null = null;
  let providerCalls = 0;
  const reservation: PaymentCreationReservation = {
    async reserve(input) {
      if (token) return false;
      token = input.token;
      return true;
    },
    async complete(input) {
      if (token !== input.token) return false;
      token = null;
      return true;
    },
    async release(input) {
      if (token === input.token) token = null;
    },
  };

  const input = {
    orderId: 12,
    expectedPaymentId: null,
    expectedStatus: "pending",
    orderNumber: "12",
    create: async () => {
      providerCalls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { id: 987, gw_url: "https://gateway.example/pay" };
    },
  };

  const results = await Promise.all([
    createReservedPayment(reservation, input),
    createReservedPayment(reservation, input),
  ]);
  assert.equal(providerCalls, 1);
  assert.deepEqual(results.map((result) => result.kind).sort(), ["busy", "created"]);
});
