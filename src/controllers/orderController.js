
import prisma from "../config/prisma.js";
import razorpay from "../config/razorpay.js";

export const createOrder = async (req, res) => {
  try {
    const productId = Number(req.body.productId);
    const quantity = Number(req.body.quantity ?? 1);

    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 10
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID or quantity"
      });
    }

    // Find the product in our database
    const product = await prisma.product.findUnique({
      where: { id: productId }
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found"
      });
    }

    // Calculate amount in paise
    const amount = product.price * quantity;

    // Create our internal order
    const order = await prisma.order.create({
      data: {
        productId,
        quantity,
        amount,
        payment: {
          create: {}
        }
      }
    });

    // Create an order with Razorpay
    const razorpayOrder = await razorpay.orders.create({
      amount,
      currency: "INR",
      receipt: `ts_${order.id}`
    });

    // Save Razorpay order ID in our database
    await prisma.payment.update({
      where: { orderId: order.id },
      data: {
        providerOrderId: razorpayOrder.id
      }
    });

    return res.status(201).json({
      success: true,
      message: "Payment order created successfully",
      data: {
        internalOrderId: order.id,
        razorpayOrderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        keyId: process.env.RAZORPAY_KEY_ID
      }
    });

  } catch (error) {
    console.error("Payment order creation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create payment order"
    });
  }
};
