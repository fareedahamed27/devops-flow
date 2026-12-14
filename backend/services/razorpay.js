// Minimal Razorpay client (REST, no SDK): create orders and verify signatures.
// Payments are switched on only when RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set;
// without them the couple report stays free, so local dev keeps working.
const crypto = require('crypto');

const API_BASE = (process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com/v1').replace(/\/$/, '');
const keyId = () => process.env.RAZORPAY_KEY_ID || '';
const keySecret = () => process.env.RAZORPAY_KEY_SECRET || '';

const isEnabled = () => Boolean(keyId() && keySecret());
const isTestMode = () => keyId().startsWith('rzp_test_');

const couplePricePaise = () => {
  const inr = Number(process.env.COUPLE_REPORT_PRICE_INR || 299);
  if (!Number.isFinite(inr) || inr < 1) throw new Error('COUPLE_REPORT_PRICE_INR must be a positive number');
  return Math.round(inr * 100);
};

const createOrder = async ({ amountPaise, receipt, notes }) => {
  const res = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${keyId()}:${keySecret()}`).toString('base64')}`,
    },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.id) {
    // Never log the auth header; Razorpay's error description is safe to log
    throw new Error(`Razorpay order failed (${res.status}): ${body?.error?.description || 'no description'}`);
  }
  return body;
};

const safeEqualHex = (a, b) => {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');

// Checkout success callback: signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret)
const verifyPaymentSignature = ({ orderId, paymentId, signature }) =>
  Boolean(orderId && paymentId && signature) && safeEqualHex(hmac(keySecret(), `${orderId}|${paymentId}`), signature);

// Webhook: signature = HMAC_SHA256(raw request body, webhook secret)
const verifyWebhookSignature = (rawBody, signature) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
  return Boolean(secret && signature) && safeEqualHex(hmac(secret, rawBody), signature);
};

module.exports = { isEnabled, isTestMode, keyId, couplePricePaise, createOrder, verifyPaymentSignature, verifyWebhookSignature };
