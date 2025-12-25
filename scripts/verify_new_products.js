const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'output');
const INPUT = path.join(ROOT, 'data', 'input');
const dedupPath = path.join(OUT, 'NewProduct.products.dedup.json');
const usersPath = path.join(INPUT, 'DAChuyenNganh.users.json');
const categoriesPath = path.join(INPUT, 'DAChuyenNganh.categories.json');

const products = fs.existsSync(dedupPath) ? JSON.parse(fs.readFileSync(dedupPath,'utf8')) : [];
const users = fs.existsSync(usersPath) ? JSON.parse(fs.readFileSync(usersPath,'utf8')) : [];
const categories = fs.existsSync(categoriesPath) ? JSON.parse(fs.readFileSync(categoriesPath,'utf8')) : [];

console.log('Total dedup products:', products.length);
const shopOwners = users.filter(u => (u.roles||u.role||'').toString().toLowerCase().includes('shop_owner') || (Array.isArray(u.roles) && u.roles.map(r=>r.toLowerCase()).includes('shop_owner')));
const ownerIds = new Set(products.map(p => p.owner && p.owner.$oid ? p.owner.$oid : (p.owner && p._id ? p._id : null)).filter(Boolean));
console.log('Unique owners used:', ownerIds.size, ' (shop_owner pool size:', shopOwners.length, ')');

// duplicates check (by source id + name if present else name|price|category)
const seen = new Set();
const dups = [];
for(const p of products){ const key = p.source && p.source.id ? (p.source.type+'|'+p.source.id+'|'+(p.name||'').toLowerCase()) : `${(p.name||'').toLowerCase()}|${p.price}|${p.category && p.category.$oid? p.category.$oid : p.category}`; if(seen.has(key)){ dups.push({key, name: p.name, price: p.price, category: p.category}); } else seen.add(key); }
console.log('Duplicate entries found after dedupe:', dups.length);
if(dups.length>0) console.log(dups.slice(0,10));

// category coverage
const cats = new Set(products.map(p => p.category && (p.category.$oid || p.category)).filter(Boolean));
console.log('Unique categories referenced:', cats.size);

// sample of products that were augmented (name contains suffixes)
const aug = products.filter(p => / - |\(|\)/.test(p.name));
console.log('Potential augmented products count:', aug.length);

console.log('Done.');
