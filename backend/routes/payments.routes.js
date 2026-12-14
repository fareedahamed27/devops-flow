const express = require('express');
const { authenticateToken } = require('../middleware/auth.middleware');
const { getCoupleReportAccess, createCoupleReportOrder, verifyCoupleReportPayment } = require('../controllers/payments.controller');

const router = express.Router();

// The webhook is mounted separately in app.js (it needs the raw body)
router.get('/couple-report', authenticateToken, getCoupleReportAccess);
router.post('/couple-report/order', authenticateToken, createCoupleReportOrder);
router.post('/couple-report/verify', authenticateToken, verifyCoupleReportPayment);

module.exports = router;
