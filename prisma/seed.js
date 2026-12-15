
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const products = [
  {
    name: "Cute Wallpaper Pack",
    slug: "cute-wallpaper-pack",
    description: "A collection of 5 aesthetic mobile wallpapers.",
    price: 500
  },
  {
    name: "Minimal Planner",
    slug: "minimal-planner",
    description: "A simple digital daily planner.",
    price: 1000
  },
  {
    name: "Study Tracker",
    slug: "study-tracker",
    description: "A digital tracker for your study goals.",
    price: 1500
  }
];

async function main() {
  for (const product of products) {
    await prisma.product.upsert({
      where: { slug: product.slug },
      update: product,
      create: product
    });
  }

  console.log("Sample products added successfully!");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
