import { apiFetch } from "@/lib/api";

type RazorpayPaymentResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayCheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: RazorpayPaymentResponse) => void;
  modal: { ondismiss: () => void };
};

type RazorpayCheckoutInstance = {
  open: () => void;
  on: (event: "payment.failed", handler: (response: { error?: { description?: string } }) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayCheckoutInstance;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Could not load Razorpay Checkout. Please try again."));
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
}

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error ?? "Razorpay checkout failed.");
  }
  return data as T;
}

export async function payForBooking(bookingId: string): Promise<boolean> {
  const orderResponse = await apiFetch("/api/razorpay/orders", {
    method: "POST",
    body: JSON.stringify({ bookingId })
  });
  const order = await readJson<{
    keyId: string;
    orderId: string;
    amount: number;
    currency: string;
  }>(orderResponse);

  await loadRazorpay();
  const RazorpayCheckout = window.Razorpay;
  if (!RazorpayCheckout) {
    throw new Error("Razorpay Checkout did not initialize. Please try again.");
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (result: boolean) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    const fail = (error: Error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };

    const checkout = new RazorpayCheckout({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      name: "LocalPulse",
      description: "Local service booking",
      order_id: order.orderId,
      handler: async (payment) => {
        try {
          const verificationResponse = await apiFetch("/api/razorpay/verify", {
            method: "POST",
            body: JSON.stringify({ bookingId, ...payment })
          });
          await readJson<{ ok: boolean }>(verificationResponse);
          finish(true);
        } catch (error) {
          fail(error instanceof Error ? error : new Error("Could not verify payment."));
        }
      },
      modal: {
        ondismiss: () => finish(false)
      }
    });

    checkout.on("payment.failed", (response) => {
      fail(new Error(response.error?.description ?? "Payment failed. Please try again."));
    });
    checkout.open();
  });
}
