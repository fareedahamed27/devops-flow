// Loads Razorpay Checkout on demand (only when someone actually pays) and opens it for an order.
const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance { open: () => void; on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void }
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;
declare global { interface Window { Razorpay?: RazorpayCtor } }

let loading: Promise<RazorpayCtor> | null = null;

export const loadCheckout = (): Promise<RazorpayCtor> => {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = CHECKOUT_SRC;
      s.async = true;
      s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Checkout failed to load')));
      s.onerror = () => { loading = null; reject(new Error('Could not reach Razorpay. Check your connection and try again.')); };
      document.body.appendChild(s);
    });
  }
  return loading;
};

export interface CheckoutOrder {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  prefill: { name?: string; email?: string };
}

/** Resolves with the signed result on success; rejects with a readable message on failure; resolves null if dismissed. */
export const openCheckout = async (order: CheckoutOrder, description: string): Promise<RazorpaySuccess | null> => {
  const Razorpay = await loadCheckout();
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amountPaise,
      currency: order.currency,
      name: 'RelationSync',
      description,
      prefill: order.prefill,
      theme: { color: '#9333ea' },
      handler: (r: RazorpaySuccess) => resolve(r),
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on('payment.failed', (r) => reject(new Error(r.error?.description || 'Payment failed')));
    rzp.open();
  });
};

export const formatInr = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
