const pool = require('../db');
const razorpay = require('../services/razorpay');

const PRODUCT = 'couple_report';
const ID_PATTERN = /^[A-Za-z0-9_]{6,64}$/;

const findCouple = async (userId) => (await pool.query(
  'SELECT id, partner_a_id, partner_b_id FROM couples WHERE partner_a_id = $1 OR partner_b_id = $1 ORDER BY paired_at DESC LIMIT 1',
  [userId]
)).rows[0];

const pairOf = (couple) => [Math.min(couple.partner_a_id, couple.partner_b_id), Math.max(couple.partner_a_id, couple.partner_b_id)];

// True when this couple may create a couple report (payments off, or either partner has paid)
const isCoupleUnlocked = async (couple) => {
  if (!razorpay.isEnabled()) return true;
  const [low, high] = pairOf(couple);
  const { rows } = await pool.query(
    "SELECT 1 FROM payments WHERE pair_low = $1 AND pair_high = $2 AND product = $3 AND status = 'paid' LIMIT 1",
    [low, high, PRODUCT]
  );
  return rows.length > 0;
};

const markPaid = async (orderId, paymentId) => {
  const { rows } = await pool.query(
    `UPDATE payments SET status = 'paid', payment_id = COALESCE(payment_id, $2), paid_at = COALESCE(paid_at, NOW())
     WHERE order_id = $1 RETURNING id, status`,
    [orderId, paymentId]
  );
  return rows[0];
};

// GET /api/payments/couple-report
const getCoupleReportAccess = async (req, res) => {
  try {
    const couple = await findCouple(req.user.id);
    const enabled = razorpay.isEnabled();
    res.json({
      success: true,
      data: {
        required: enabled,
        unlocked: couple ? await isCoupleUnlocked(couple) : false,
        amountPaise: enabled ? razorpay.couplePricePaise() : 0,
        currency: 'INR',
        testMode: enabled && razorpay.isTestMode(),
      },
    });
  } catch (error) {
    console.error('getCoupleReportAccess error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// POST /api/payments/couple-report/order
const createCoupleReportOrder = async (req, res) => {
  try {
    if (!razorpay.isEnabled()) return res.status(400).json({ success: false, message: 'Payments are not switched on' });
    const couple = await findCouple(req.user.id);
    if (!couple) return res.status(400).json({ success: false, message: 'Pair with your partner first' });
    if (await isCoupleUnlocked(couple)) return res.status(409).json({ success: false, message: 'Your couple report is already unlocked' });

    const [low, high] = pairOf(couple);
    const amountPaise = razorpay.couplePricePaise();
    const order = await razorpay.createOrder({
      amountPaise,
      receipt: `cr_${low}_${high}_${Date.now()}`.slice(0, 40),
      notes: { product: PRODUCT, user_id: String(req.user.id), pair: `${low}-${high}` },
    });
    await pool.query(
      'INSERT INTO payments (user_id, pair_low, pair_high, product, order_id, amount_paise, currency) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [req.user.id, low, high, PRODUCT, order.id, amountPaise, 'INR']
    );

    const me = (await pool.query('SELECT name, email FROM users WHERE id = $1', [req.user.id])).rows[0] || {};
    res.status(201).json({
      success: true,
      data: {
        keyId: razorpay.keyId(),
        orderId: order.id,
        amountPaise,
        currency: 'INR',
        prefill: { name: me.name || '', email: me.email || '' },
      },
    });
  } catch (error) {
    console.error('createCoupleReportOrder error:', error.message);
    res.status(502).json({ success: false, message: 'Could not start the payment. Please try again.' });
  }
};

// POST /api/payments/couple-report/verify  (called by the browser after Checkout succeeds)
const verifyCoupleReportPayment = async (req, res) => {
  try {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
    if (![orderId, paymentId, signature].every((v) => typeof v === 'string' && ID_PATTERN.test(v))) {
      return res.status(400).json({ success: false, message: 'Invalid payment details' });
    }
    if (!razorpay.verifyPaymentSignature({ orderId, paymentId, signature })) {
      return res.status(400).json({ success: false, message: 'Payment could not be verified' });
    }
    // The order must belong to this user's current pair
    const couple = await findCouple(req.user.id);
    const order = (await pool.query('SELECT pair_low, pair_high FROM payments WHERE order_id = $1', [orderId])).rows[0];
    if (!couple || !order) return res.status(404).json({ success: false, message: 'Order not found' });
    const [low, high] = pairOf(couple);
    if (order.pair_low !== low || order.pair_high !== high) {
      return res.status(403).json({ success: false, message: 'This payment belongs to a different couple' });
    }
    await markPaid(orderId, paymentId);
    res.json({ success: true, data: { unlocked: true } });
  } catch (error) {
    console.error('verifyCoupleReportPayment error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// POST /api/payments/webhook  (raw body; Razorpay calls this even if the browser closed mid-payment)
const razorpayWebhook = async (req, res) => {
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    if (!razorpay.verifyWebhookSignature(raw, req.get('x-razorpay-signature'))) {
      return res.status(400).json({ success: false });
    }
    const event = JSON.parse(raw);
    const payment = event?.payload?.payment?.entity;
    if (['payment.captured', 'order.paid'].includes(event.event) && payment?.order_id) {
      await markPaid(payment.order_id, payment.id);
    } else if (event.event === 'payment.failed' && payment?.order_id) {
      await pool.query("UPDATE payments SET status = 'failed' WHERE order_id = $1 AND status = 'created'", [payment.order_id]);
    } else if (event.event === 'refund.processed' && payment?.order_id) {
      await pool.query("UPDATE payments SET status = 'refunded' WHERE order_id = $1", [payment.order_id]);
    }
    res.json({ success: true });
  } catch (error) {
    console.error('razorpayWebhook error:', error.message);
    res.status(500).json({ success: false }); // Razorpay retries
  }
};

module.exports = { isCoupleUnlocked, getCoupleReportAccess, createCoupleReportOrder, verifyCoupleReportPayment, razorpayWebhook };
