
import crypto from "crypto";
import prisma from "../config/prisma.js";

export const handleRazorpayWebhook = async (req, res) => {
  try {
    // 1. Get Razorpay's signature
    const receivedSignature =
      req.headers["x-razorpay-signature"];

    if (!receivedSignature || !Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook request"
      });
    }

    // 2. Generate our own signature using the raw request body
    const generatedSignature = crypto
      .createHmac(
        "sha256",
        process.env.RAZORPAY_WEBHOOK_SECRET
      )
      .update(req.body)
      .digest("hex");

    const expectedBuffer = Buffer.from(generatedSignature, "hex");
    const receivedBuffer = Buffer.from(receivedSignature, "hex");

    // 3. Verify webhook authenticity
    if (
      !/^[a-fA-F0-9]{64}$/.test(receivedSignature) ||
      expectedBuffer.length !== receivedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook signature"
      });
    }

    // 4. Parse body only after signature verification
    const event = JSON.parse(req.body.toString("utf8"));

    const payment = event.payload?.payment?.entity;

    if (!payment) {
      return res.status(200).json({
        success: true,
        message: "No payment entity to process"
      });
    }

    const razorpayOrderId = payment.order_id;
    const razorpayPaymentId = payment.id;

    if (!razorpayOrderId || !razorpayPaymentId) {
      return res.status(400).json({
        success: false,
        message: "Missing payment identifiers"
      });
    }

    // 5. Find our internal payment record
    const paymentRecord = await prisma.payment.findUnique({
      where: {
        providerOrderId: razorpayOrderId
      },
      include: {
        order: true
      }
    });

    if (!paymentRecord) {
      console.error("Webhook: Unknown Razorpay order", razorpayOrderId);

      // Acknowledge the event so Razorpay doesn't keep retrying
      return res.status(200).json({
        success: true,
        message: "Order not found in TinyStore"
      });
    }

    const order = paymentRecord.order;

    // 6. Handle successful captured payment
    if (event.event === "payment.captured") {
      if (
        payment.status !== "captured" ||
        payment.amount !== order.amount ||
        payment.currency !== "INR"
      ) {
        return res.status(400).json({
          success: false,
          message: "Payment details do not match the order"
        });
      }

      // Don't overwrite a different successful payment
      if (paymentRecord.status === "SUCCESS") {
        return res.status(200).json({
          success: true,
          message: "Payment already processed"
        });
      }

      await prisma.$transaction(async (tx) => {
        const updated = await tx.payment.updateMany({
          where: {
            id: paymentRecord.id,
            status: "CREATED"
          },
          data: {
            providerPaymentId: razorpayPaymentId,
            status: "SUCCESS"
          }
        });

        if (updated.count === 1) {
          await tx.order.update({
            where: {
              id: order.id
            },
            data: {
              status: "PAID"
            }
          });
        }
      });
    }

    // 7. Handle failed payment
    else if (event.event === "payment.failed") {
        console.log("Razorpay payment attempt failed:", {
        orderId: order.id,
        paymentId: razorpayPaymentId,
        reason: payment.error_description
        });
    
        // Keep the order PENDING so the customer can retry.
        // A later payment.captured event can still mark it PAID.
    }

    return res.status(200).json({
      success: true,
      message: "Webhook processed"
    });

  } catch (error) {
    console.error("Razorpay webhook error:", error);

    return res.status(500).json({
      success: false,
      message: "Webhook processing failed"
    });
  }
};
