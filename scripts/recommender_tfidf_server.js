const express = require('express');
const fs = require('fs');
const path = require('path');
const natural = require('natural');
const cors = require('cors');
const { MongoClient } = require('mongodb');
require('dotenv').config();

const PORT = process.env.PORT ? Number(process.env.PORT) : 7001;
const DATA_FILE = path.join(__dirname, '..', 'data', 'output', 'NewProduct.products.dedup.json');
const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME || '';
const PRODUCTS_COLLECTION = process.env.PRODUCTS_COLLECTION || 'products';
const MAX_LIMIT = 100;

const app = express();
app.use(cors());
app.use(express.json());

let products = [];
let tfidf = new natural.TfIdf();
const productMap = new Map();
let docVectors = [];
let mongoClient = null;
let dataSource = 'json';

function getId(p){
  if(!p) return null;
  if(p._id){
    if(typeof p._id === 'string') return p._id;
    if(p._id.$oid) return p._id.$oid;
    if(p._id.$uuid) return p._id.$uuid;
    if(typeof p._id.toString === 'function') return p._id.toString();
  }
  if(p.id) return p.id;
  return null;
}

function getCategoryName(category){
  if(!category) return '';
  if(typeof category === 'string') return category;
  if(typeof category === 'object'){
    if(category.name) return category.name;
    if(category.$oid) return category.$oid;
    if(typeof category.toString === 'function') return category.toString();
  }
  return '';
}

function normalizeText(s){
  if(!s) return '';
  return s.toString().toLowerCase().replace(/[^\p{L}\d\s]+/gu, ' ').replace(/\s+/g,' ').trim();
}

function buildDocVectors(){
  docVectors = products.map((p, idx) => {
    const terms = tfidf.listTerms(idx); 
    const vec = Object.create(null);
    let norm2 = 0;
    for(const t of terms){ vec[t.term] = t.tfidf; norm2 += t.tfidf * t.tfidf; }
    return { vec, norm: Math.sqrt(norm2) };
  });
}

function cosineVec(a, anorm, b, bnorm){
  if(!a || !b) return 0;
  let dot = 0;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if(aKeys.length <= bKeys.length){
    for(const k of aKeys){ if(b[k]) dot += a[k] * b[k]; }
  } else {
    for(const k of bKeys){ if(a[k]) dot += a[k] * b[k]; }
  }
  if(anorm === 0 || bnorm === 0) return 0;
  return dot / (anorm * bnorm);
}

async function ensureMongoClient(){
  if(!MONGODB_URI){
    return null;
  }
  if(mongoClient){
    return mongoClient;
  }
  mongoClient = new MongoClient(MONGODB_URI, {
    maxPoolSize: 3,
    serverSelectionTimeoutMS: 6000
  });
  await mongoClient.connect();
  console.log('✅ Connected to MongoDB for recommender dataset.');
  return mongoClient;
}

function resolveDbName(){
  if(MONGODB_DB_NAME){
    return MONGODB_DB_NAME;
  }
  try {
    const parsed = new URL(MONGODB_URI);
    const pathname = (parsed.pathname || '').replace(/^\//, '');
    return pathname || undefined;
  } catch (error) {
    return undefined;
  }
}

async function loadFromMongo(){
  if(!MONGODB_URI){
    return [];
  }
  try{
    const client = await ensureMongoClient();
    if(!client){
      return [];
    }
    const dbName = resolveDbName() || 'test';
    const db = client.db(dbName);
    const collection = db.collection(PRODUCTS_COLLECTION);
    const cursor = collection.find({}, {
      projection: {
        name: 1,
        description: 1,
        price: 1,
        images: 1,
        category: 1,
        inStock: 1,
        stockQuantity: 1
      }
    });
    const docs = await cursor.toArray();
    return docs.filter(Boolean);
  } catch (error) {
    console.error('[MongoLoader] Failed to fetch products:', error.message);
    return [];
  }
}

function loadFromFile(){
  if(!fs.existsSync(DATA_FILE)){
    return [];
  }
  const raw = fs.readFileSync(DATA_FILE,'utf8');
  return JSON.parse(raw).filter(Boolean);
}

async function loadAndTrain(){
  console.log('⏳ Loading data and training TF-IDF...');
  let dataset = [];
  dataSource = 'json';

  if(MONGODB_URI){
    dataset = await loadFromMongo();
    if(dataset.length){
      dataSource = 'mongodb';
    }
  }

  if(!dataset.length){
    dataset = loadFromFile();
  }

  if(!dataset.length){
    throw new Error('No product data found. Ensure MongoDB or JSON dataset is available.');
  }

  products = dataset;
  productMap.clear();
  tfidf = new natural.TfIdf();

  products.forEach((p, idx) => {
    const id = getId(p) || String(idx);
    productMap.set(id, idx);
    const categoryName = getCategoryName(p.category);
    const doc = normalizeText(`${p.name || ''} ${p.description || ''} ${categoryName}`);
    tfidf.addDocument(doc);
  });

  buildDocVectors();
  console.log(`✅ Trained on ${products.length} products (source: ${dataSource}).`);
}

app.get('/health', (req,res)=> res.json({ status: 'ok', products: products.length, source: dataSource }));

function resolveLimit(rawValue, fallback = 10){
  const parsed = Number(rawValue);
  if(Number.isFinite(parsed)){
    return Math.max(1, Math.min(MAX_LIMIT, Math.floor(parsed)));
  }
  return fallback;
}

app.get('/recommend/:id', (req, res) => {
  const inputId = req.params.id;
  const k = resolveLimit(req.query.k);
  if(!productMap.has(inputId)) return res.status(404).json({ error: 'Product not found' });
  const idx = productMap.get(inputId);
  const base = docVectors[idx];
  const scores = [];
  for(let i=0;i<docVectors.length;i++){
    if(i===idx) continue;
    const sim = cosineVec(base.vec, base.norm, docVectors[i].vec, docVectors[i].norm);
    scores.push({ idx: i, score: sim });
  }
  scores.sort((a,b)=>b.score - a.score);
  const top = scores.slice(0,k).map(s => {
    const p = products[s.idx];
    return { id: getId(p), name: p.name, price: p.price, image: (p.images && p.images[0]) || null, score: Number(s.score.toFixed(4)) };
  });
  res.json({ source_id: inputId, source_name: products[idx].name, recommendations: top });
});

app.get('/recommend_by_text', (req, res) => {
  const text = req.query.text || '';
  const k = resolveLimit(req.query.k);
  if(!text) return res.status(400).json({ error: 'Provide ?text=...' });
  const cleaned = normalizeText(text);
  const scores = [];
  tfidf.tfidfs(cleaned, function(i, measure){ scores.push({ idx: i, score: measure }); });
  scores.sort((a,b)=>b.score - a.score);
  const top = scores.slice(0,k).map(s => {
    const p = products[s.idx];
    return { id: getId(p), name: p.name, price: p.price, image: (p.images && p.images[0]) || null, score: Number(s.score.toFixed(4)) };
  });
  res.json({ query: text, recommendations: top });
});

app.post('/reload', async (req,res) => {
  try{
    await loadAndTrain();
    return res.json({ status: 'reloaded', products: products.length, source: dataSource });
  }catch(err){
    console.error('Reload failed:', err);
    return res.status(500).json({ error: String(err.message || err) });
  }
});

async function shutdown(){
  if(mongoClient){
    try{
      await mongoClient.close();
      console.log('🛑 MongoDB connection closed.');
    }catch(error){
      console.warn('Failed to close MongoDB connection cleanly:', error.message);
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

(async () => {
  try{
    await loadAndTrain();
    app.listen(PORT, () => console.log(`✅ Recommender TF-IDF server listening on port ${PORT}`));
  } catch (error) {
    console.error('Failed to bootstrap recommender service:', error);
    process.exit(1);
  }
})();

module.exports = { app };
