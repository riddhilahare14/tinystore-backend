
import crypto from "crypto";
import prisma from "../config/prisma.js";
import razorpay from "../config/razorpay.js";

export const verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = req.body;

    // 1. Validate request data
    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing payment verification details"
      });
    }

    // 2. Find the corresponding payment and order
    const paymentRecord = await prisma.payment.findUnique({
      where: {
        providerOrderId: razorpay_order_id
      },
      include: {
        order: true
      }
    });

    if (!paymentRecord || !paymentRecord.order) {
      return res.status(404).json({
        success: false,
        message: "Payment order not found"
      });
    }

    const order = paymentRecord.order;

    // 3. Generate our own signature
    const generatedSignature = crypto
      .createHmac(
        "sha256",
        process.env.RAZORPAY_KEY_SECRET
      )
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    // 4. Compare signatures securely
    const expectedBuffer = Buffer.from(
      generatedSignature,
      "hex"
    );

    const receivedBuffer = Buffer.from(
      razorpay_signature,
      "hex"
    );

    if (
      !/^[a-fA-F0-9]{64}$/.test(razorpay_signature) ||
      expectedBuffer.length !== receivedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment signature"
      });
    }

    // 5. Handle repeated verification
    if (paymentRecord.status === "SUCCESS") {
      if (
        paymentRecord.providerPaymentId === razorpay_payment_id &&
        order.status === "PAID"
      ) {
        return res.status(200).json({
          success: true,
          message: "Payment already verified",
          data: {
            orderId: order.id,
            paymentStatus: "SUCCESS",
            orderStatus: "PAID"
          }
        });
      }

      return res.status(409).json({
        success: false,
        message: "Order has already been paid"
      });
    }

    // 6. Fetch payment details directly from Razorpay
    const razorpayPayment = await razorpay.payments.fetch(
      razorpay_payment_id
    );

    // 7. Verify payment details
    if (
      razorpayPayment.order_id !== razorpay_order_id ||
      razorpayPayment.amount !== order.amount ||
      razorpayPayment.currency !== "INR"
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment details do not match our order"
      });
    }

    if (razorpayPayment.status !== "captured") {
      return res.status(409).json({
        success: false,
        message: "Payment has not been captured yet"
      });
    }

    // 8. Update both records atomically
    await prisma.$transaction([
      prisma.payment.update({
        where: {
          orderId: order.id
        },
        data: {
          providerPaymentId: razorpay_payment_id,
          status: "SUCCESS"
        }
      }),

      prisma.order.update({
        where: {
          id: order.id
        },
        data: {
          status: "PAID"
        }
      })
    ]);

    return res.status(200).json({
      success: true,
      message: "Payment verified successfully",
      data: {
        orderId: order.id,
        paymentId: razorpay_payment_id,
        paymentStatus: "SUCCESS",
        orderStatus: "PAID"
      }
    });

  } catch (error) {
    console.error("Payment verification error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify payment"
    });
  }
};
