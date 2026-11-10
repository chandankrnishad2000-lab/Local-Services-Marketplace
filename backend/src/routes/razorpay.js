const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const Payment = require('../models/Payment');
const Booking = require('../models/Booking');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;
const razorpay = keyId && keySecret
  ? new Razorpay({ key_id: keyId, key_secret: keySecret })
  : null;

function isValidSignature(orderId, paymentId, signature) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

router.post('/orders', requireRole('CUSTOMER'), async (req, res) => {
  try {
    if (!razorpay) {
      return res.status(503).json({ error: 'Razorpay is not configured on the server.' });
    }

    const { bookingId } = req.body;
    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({ error: 'Invalid bookingId.' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking || booking.customerId.toString() !== req.user.id) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    const payment = await Payment.findOne({ bookingId: booking._id });
    if (!payment) {
      return res.status(404).json({ error: 'Payment not found.' });
    }
    if (payment.status === 'PAID') {
      return res.status(409).json({ error: 'This booking has already been paid.' });
    }
    if (payment.currency.toLowerCase() !== 'inr') {
      return res.status(400).json({ error: 'Razorpay checkout currently supports INR bookings only.' });
    }
    if (!Number.isSafeInteger(payment.amountCents) || payment.amountCents <= 0) {
      return res.status(400).json({ error: 'Invalid payment amount.' });
    }

    const order = await razorpay.orders.create({
      amount: payment.amountCents,
      currency: payment.currency.toUpperCase(),
      receipt: booking._id.toString(),
      notes: { bookingId: booking._id.toString() }
    });

    payment.razorpayOrderId = order.id;
    await payment.save();

    res.json({
      keyId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency
    });
  } catch (err) {
    console.error('Razorpay order error:', err);
    res.status(500).json({ error: 'Could not start Razorpay checkout.' });
  }
});

router.post('/verify', requireRole('CUSTOMER'), async (req, res) => {
  try {
    if (!razorpay) {
      return res.status(503).json({ error: 'Razorpay is not configured on the server.' });
    }

    const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
    if (!mongoose.Types.ObjectId.isValid(bookingId) ||
        typeof orderId !== 'string' ||
        typeof paymentId !== 'string') {
      return res.status(400).json({ error: 'Invalid payment details.' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking || booking.customerId.toString() !== req.user.id) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    const payment = await Payment.findOne({ bookingId: booking._id });
    if (!payment || payment.razorpayOrderId !== orderId) {
      return res.status(400).json({ error: 'Payment order does not match this booking.' });
    }

    if (!isValidSignature(orderId, paymentId, signature)) {
      return res.status(400).json({ error: 'Payment verification failed.' });
    }

    if (payment.status === 'PAID') {
      if (payment.razorpayPaymentId === paymentId) {
        return res.json({ ok: true, paymentStatus: 'PAID' });
      }
      return res.status(409).json({ error: 'This booking has already been paid.' });
    }

    const verifiedPayment = await razorpay.payments.fetch(paymentId);
    if (verifiedPayment.order_id !== orderId ||
        verifiedPayment.amount !== payment.amountCents ||
        verifiedPayment.currency.toLowerCase() !== payment.currency.toLowerCase() ||
        verifiedPayment.status !== 'captured') {
      return res.status(400).json({ error: 'Payment is not captured for this booking.' });
    }

    payment.status = 'PAID';
    payment.razorpayPaymentId = paymentId;
    if (['card', 'upi', 'netbanking'].includes(verifiedPayment.method)) {
      payment.method = verifiedPayment.method;
    }
    await payment.save();

    res.json({ ok: true, paymentStatus: 'PAID' });
  } catch (err) {
    console.error('Razorpay verification error:', err);
    res.status(500).json({ error: 'Could not verify Razorpay payment.' });
  }
});

module.exports = router;
