# Train AI - Content-based Recommender (TF-IDF)

This repository contains a small TF-IDF based recommender service used in the DACN project.

- scripts/recommender_tfidf_server.js — Express server that trains TF-IDF from product data and exposes endpoints:
  - GET /health
  - GET /recommend/:id?k=<k>
  - GET /recommend_by_text?text=...&k=<k>
  - POST /reload

Configuration (use .env):
- PORT (default 7001)
- MONGODB_URI (optional): use to load products from a MongoDB collection
- MONGODB_DB_NAME
- PRODUCTS_COLLECTION (default: products)

To run:

1. Install dependencies: `npm install`
2. Start dev server: `npm run dev`
3. Check `GET /health` and call `/recommend/:id`

Notes:
- The server will fallback to `data/output/NewProduct.products.dedup.json` when MongoDB is not configured.
- Do not commit production secrets into `.env`.
