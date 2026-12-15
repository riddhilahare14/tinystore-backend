import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import productRoutes from "./src/routes/productRoutes.js";
import orderRoutes from "./src/routes/orderRoutes.js";
import paymentRoutes from "./src/routes/paymentRoutes.js";
import webhookRoutes from "./src/routes/webhookRoutes.js";

dotenv.config();

const app = express();

app.use(cors());

// Webhook route MUST come before express.json()
app.use("/api/webhooks/razorpay", webhookRoutes);

// Normal JSON parsing for other APIs
app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    message: "Welcome to TinyStore API!",
    status: "Running"
  });
});

app.use("/api/products", productRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});