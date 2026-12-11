import { randomUUID } from "node:crypto";

export interface GoPayOrder {
  id: number;
  total: number | string;
  gopay_payment_order_number?: string | null;
}

export interface GoPayPaymentStatus {
  id?: string | number;
  state?: string;
  order_number?: string | number;
  amount?: string | number;
  currency?: string;
  goid?: string | number;
  target?: { goid?: string | number };
  gw_url?: string;
}

export function isRetryOwner(orderUserId: number | null, userId: number | null): boolean {
  return userId !== null && orderUserId === userId;
}

export function isGoPayPaymentForOrder(
  order: GoPayOrder,
  paymentId: string | number,
  status: GoPayPaymentStatus | null | undefined,
  merchantId: number,
): boolean {
  if (!status || typeof status !== "object") return false;
  const expectedOrderNumber = order.gopay_payment_order_number;
  const receivedOrderNumber = String(status.order_number ?? "");
  const legacyOrderNumber = new RegExp(`^${order.id}(?:-r\\d+)?$`);
  const receivedGoId = status.target?.goid ?? status.goid;

  return (
    String(status.id ?? "") === String(paymentId) &&
    (expectedOrderNumber
      ? receivedOrderNumber === expectedOrderNumber
      : legacyOrderNumber.test(receivedOrderNumber)) &&
    Number(status.amount) === Math.round(Number(order.total) * 100) &&
    status.currency === "CZK" &&
    Number(receivedGoId) === merchantId
  );
}

export type ExistingPaymentAction = "paid" | "reuse" | "retry" | "reject";

export function getExistingPaymentAction(state: string | undefined): ExistingPaymentAction {
  if (state === "PAID") return "paid";
  if (state === "CREATED" || state === "PAYMENT_METHOD_CHOSEN" || state === "AUTHORIZED") {
    return "reuse";
  }
  if (state === "CANCELED" || state === "TIMEOUTED") return "retry";
  return "reject";
}

export interface PaymentCreationReservation {
  reserve(input: {
    orderId: number;
    expectedPaymentId: string | number | null;
    expectedStatus: string;
    token: string;
    orderNumber: string;
  }): Promise<boolean>;
  complete(input: {
    orderId: number;
    expectedPaymentId: string | number | null;
    expectedStatus: string;
    token: string;
    orderNumber: string;
    paymentId: string | number;
  }): Promise<boolean>;
  release(input: { orderId: number; token: string }): Promise<void>;
}

export type ReservedPaymentResult =
  | { kind: "busy" }
  | { kind: "failed"; error: unknown }
  | { kind: "indeterminate" }
  | { kind: "created"; payment: Record<string, any> }
  | { kind: "unbound" };

export async function createReservedPayment(
  reservation: PaymentCreationReservation,
  input: {
    orderId: number;
    expectedPaymentId: string | number | null;
    expectedStatus: string;
    orderNumber: string;
    create: () => Promise<Record<string, any>>;
  },
): Promise<ReservedPaymentResult> {
  const token = randomUUID();
  const reserved = await reservation.reserve({
    orderId: input.orderId,
    expectedPaymentId: input.expectedPaymentId,
    expectedStatus: input.expectedStatus,
    token,
    orderNumber: input.orderNumber,
  });
  if (!reserved) return { kind: "busy" };

  const payment = await input.create();
  if ((payment?.error || payment?.errors) && !payment.id) {
    await reservation.release({ orderId: input.orderId, token });
    return { kind: "failed", error: payment.error || payment.errors };
  }
  if (!payment || (typeof payment.id !== "string" && typeof payment.id !== "number")) {
    return { kind: "indeterminate" };
  }

  const completed = await reservation.complete({
    orderId: input.orderId,
    expectedPaymentId: input.expectedPaymentId,
    expectedStatus: input.expectedStatus,
    token,
    orderNumber: input.orderNumber,
    paymentId: payment.id,
  });
  return completed ? { kind: "created", payment } : { kind: "unbound" };
}
