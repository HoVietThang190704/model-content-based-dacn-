const fs = require('fs');
const path = require('path');
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
function makeOid(){ return Date.now().toString(16).slice(0,8) + Math.random().toString(16).slice(2,16).slice(0,16); }

const ROOT = path.resolve(__dirname, '..');
const INPUT = path.join(ROOT, 'data', 'input');
const OUT = path.join(ROOT, 'data', 'output');
if(!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const dacnProductsPath = path.join(INPUT, 'DAChuyenNganh.products.json');
const dacnCategoriesPath = path.join(INPUT, 'DAChuyenNganh.categories.json');
const dacnUsersPath = path.join(INPUT, 'DAChuyenNganh.users.json');
const menuPath = path.join(INPUT, 'Menu.json');
const categoryPath = path.join(INPUT, 'Category.json');

const dacnProducts = fs.existsSync(dacnProductsPath) ? JSON.parse(fs.readFileSync(dacnProductsPath,'utf8')) : [];
const dacnCategories = fs.existsSync(dacnCategoriesPath) ? JSON.parse(fs.readFileSync(dacnCategoriesPath,'utf8')) : [];
const dacnUsers = fs.existsSync(dacnUsersPath) ? JSON.parse(fs.readFileSync(dacnUsersPath,'utf8')) : [];
const menu = fs.existsSync(menuPath) ? JSON.parse(fs.readFileSync(menuPath,'utf8')) : {};
const categoryJson = fs.existsSync(categoryPath) ? JSON.parse(fs.readFileSync(categoryPath,'utf8')) : {};

// build map of dacn categories by name lower
const dacnByName = new Map();
for(const c of dacnCategories) dacnByName.set((c.name||'').toLowerCase(), c);

function findDacnCategoryByName(name){ if(!name) return null; const key = (name||'').toLowerCase(); if(dacnByName.has(key)) return dacnByName.get(key); // try partial match
  for(const [k,c] of dacnByName.entries()){ if(key.includes(k) || k.includes(key)) return c; }
  return null; }

// build templates: external (Category.json) and dacnProducts
const externalTemplates = [];
if(categoryJson.data && Array.isArray(categoryJson.data.products)){
  for(const p of categoryJson.data.products){
    const price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
    const img = p.avatar || p.avatarTmp || p.image || (p.category && p.category.icon) || null;
    if(price && p.name){
      externalTemplates.push({
        sourceType: 'external_category',
        sourceId: p.id,
        name: p.fullName || p.name,
        price: price,
        unit: p.unit || 'kg',
        images: img ? [img] : [],
        description: p.fullName || p.name,
        categoryName: p.category && p.category.name ? p.category.name : null
      });
    }
  }
}

const dacnTemplates = [];
for(const p of dacnProducts){
  if(typeof p.price === 'number' && p.name){
    const images = Array.isArray(p.images) ? p.images.filter(x=>typeof x==='string' && x.startsWith('http')) : [];
    dacnTemplates.push({ sourceType: 'dacn_product', sourceId: p.source && p.source.id ? p.source.id : null, name: p.name, price: p.price, unit: p.unit||'kg', images, description: p.description||p.name, categoryName: null });
  }
}

if(externalTemplates.length === 0 && dacnTemplates.length === 0){ console.error('No templates found with price. Aborting.'); process.exit(1); }

// build map of dacn products by category oid for sampling images/prices
const dacnProductsByCategory = new Map();
for(const p of dacnProducts){ const catOid = p.category && p.category.$oid ? p.category.$oid : (p.category && typeof p.category === 'string' ? p.category : null); if(!catOid) continue; if(!dacnProductsByCategory.has(catOid)) dacnProductsByCategory.set(catOid, []); dacnProductsByCategory.get(catOid).push(p); }

// NOTE: Menu-based templates disabled as requested (we will only use Category.json + DAChuyenNganh products)
// Load CategoryThit.json and convert into external templates when possible (use sampled price when needed)
const categoryThitPath = path.join(INPUT, 'CategoryThit.json');
const categoryThit = fs.existsSync(categoryThitPath) ? JSON.parse(fs.readFileSync(categoryThitPath,'utf8')) : null;
let addedFromThit = 0;
if(categoryThit && categoryThit.data && Array.isArray(categoryThit.data.products)){
  for(const p of categoryThit.data.products){
    let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
    const img = p.avatar || p.avatarTmp || p.image || null;
    // try to sample price from DAChuyenNganh products in same mapped category
    if(price == null){
      const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
      const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
      const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
      if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
    }
    if(price && p.name){
      externalTemplates.push({
        sourceType: 'external_category_thit',
        sourceId: p.id,
        name: p.fullName || p.name,
        price: price,
        unit: p.unit || 'kg',
        images: img ? [img] : [],
        description: p.fullName || p.name,
        categoryName: p.category && p.category.name ? p.category.name : null
      });
      addedFromThit++;
    }
  }
  console.log('Added external templates from CategoryThit.json:', addedFromThit);
  // Load CategoryNuocCham.json and add as external templates
  const categoryNuocChamPath = path.join(INPUT, 'CategoryNuocCham.json');
  const categoryNuocCham = fs.existsSync(categoryNuocChamPath) ? JSON.parse(fs.readFileSync(categoryNuocChamPath,'utf8')) : null;
  let addedFromNuocCham = 0;
  if(categoryNuocCham && categoryNuocCham.data && Array.isArray(categoryNuocCham.data.products)){
    for(const p of categoryNuocCham.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_nuoc_cham',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'kg',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromNuocCham++;
      }
    }
    console.log('Added external templates from CategoryNuocCham.json:', addedFromNuocCham);
  }

  // Load CategoryGao.json and add as external templates
  const categoryGaoPath = path.join(INPUT, 'CategoryGao.json');
  const categoryGao = fs.existsSync(categoryGaoPath) ? JSON.parse(fs.readFileSync(categoryGaoPath,'utf8')) : null;
  let addedFromGao = 0;
  if(categoryGao && categoryGao.data && Array.isArray(categoryGao.data.products)){
    for(const p of categoryGao.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_gao',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'kg',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromGao++;
      }
    }
    console.log('Added external templates from CategoryGao.json:', addedFromGao);
  }

  // Load CategorySua.json and add as external templates
  const categorySuaPath = path.join(INPUT, 'CategorySua.json');
  const categorySua = fs.existsSync(categorySuaPath) ? JSON.parse(fs.readFileSync(categorySuaPath,'utf8')) : null;
  let addedFromSua = 0;
  if(categorySua && categorySua.data && Array.isArray(categorySua.data.products)){
    for(const p of categorySua.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_sua',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'kg',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromSua++;
      }
    }
    console.log('Added external templates from CategorySua.json:', addedFromSua);
  }

  // Load CategoryKem.json and add as external templates
  const categoryKemPath = path.join(INPUT, 'CategoryKem.json');
  const categoryKem = fs.existsSync(categoryKemPath) ? JSON.parse(fs.readFileSync(categoryKemPath,'utf8')) : null;
  let addedFromKem = 0;
  if(categoryKem && categoryKem.data && Array.isArray(categoryKem.data.products)){
    for(const p of categoryKem.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_kem',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'kg',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromKem++;
      }
    }
    console.log('Added external templates from CategoryKem.json:', addedFromKem);
  }

  // Load CategoryCaPheHoaTan.json and add as external templates
  const categoryCaPhePath = path.join(INPUT, 'CategoryCaPheHoaTan.json');
  const categoryCaPhe = fs.existsSync(categoryCaPhePath) ? JSON.parse(fs.readFileSync(categoryCaPhePath,'utf8')) : null;
  let addedFromCaPhe = 0;
  if(categoryCaPhe && categoryCaPhe.data && Array.isArray(categoryCaPhe.data.products)){
    for(const p of categoryCaPhe.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_ca_phe_hoa_tan',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'kg',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromCaPhe++;
      }
    }
    console.log('Added external templates from CategoryCaPheHoaTan.json:', addedFromCaPhe);
  }

  // Load CategoryTraKhoTuiLoc.json and add as external templates
  const categoryTraPath = path.join(INPUT, 'CategoryTraKhoTuiLoc.json');
  const categoryTra = fs.existsSync(categoryTraPath) ? JSON.parse(fs.readFileSync(categoryTraPath,'utf8')) : null;
  let addedFromTra = 0;
  if(categoryTra && categoryTra.data && Array.isArray(categoryTra.data.products)){
    for(const p of categoryTra.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_tra_kho_tui_loc',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'g',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromTra++;
      }
    }
    console.log('Added external templates from CategoryTraKhoTuiLoc.json:', addedFromTra);
  }

  // Load CategoryCaPhePhin.json and add as external templates
  const categoryCaPhePhinPath = path.join(INPUT, 'CategoryCaPhePhin.json');
  const categoryCaPhePhin = fs.existsSync(categoryCaPhePhinPath) ? JSON.parse(fs.readFileSync(categoryCaPhePhinPath,'utf8')) : null;
  let addedFromCaPhePhin = 0;
  if(categoryCaPhePhin && categoryCaPhePhin.data && Array.isArray(categoryCaPhePhin.data.products)){
    for(const p of categoryCaPhePhin.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_ca_phe_phin',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'g',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromCaPhePhin++;
      }
    }
    console.log('Added external templates from CategoryCaPhePhin.json:', addedFromCaPhePhin);
  }

  // Load CategoryBanhKeoCacLoai.json and add as external templates
  const categoryBanhKeoPath = path.join(INPUT, 'CategoryBanhKeoCacLoai.json');
  const categoryBanhKeo = fs.existsSync(categoryBanhKeoPath) ? JSON.parse(fs.readFileSync(categoryBanhKeoPath,'utf8')) : null;
  let addedFromBanhKeo = 0;
  if(categoryBanhKeo && categoryBanhKeo.data && Array.isArray(categoryBanhKeo.data.products)){
    for(const p of categoryBanhKeo.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_banh_keo',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'g',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromBanhKeo++;
      }
    }
    console.log('Added external templates from CategoryBanhKeoCacLoai.json:', addedFromBanhKeo);
  }

  // Load CategoryMiAnLien.json and add as external templates
  const categoryMiAnLienPath = path.join(INPUT, 'CategoryMiAnLien.json');
  const categoryMiAnLien = fs.existsSync(categoryMiAnLienPath) ? JSON.parse(fs.readFileSync(categoryMiAnLienPath,'utf8')) : null;
  let addedFromMiAnLien = 0;
  if(categoryMiAnLien && categoryMiAnLien.data && Array.isArray(categoryMiAnLien.data.products)){
    for(const p of categoryMiAnLien.data.products){
      let price = p.productPrices && p.productPrices.length ? p.productPrices[0].price : null;
      let img = p.avatar || p.avatarTmp || p.image || null;
      // try to sample price from DACN products in same mapped category
      if(price == null){
        const mappedCat = findDacnCategoryByName(p.category && p.category.name ? p.category.name : p.name);
        const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
        const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
        if(samples.length){ const s = pick(samples); price = typeof s.price === 'number' ? s.price : null; if(!img && s.images && s.images.length) img = s.images[0]; }
      }
      if(price && p.name){
        externalTemplates.push({
          sourceType: 'external_category_mi_an_lien',
          sourceId: p.id,
          name: p.fullName || p.name,
          price: price,
          unit: p.unit || 'g',
          images: img ? [img] : [],
          description: p.fullName || p.name,
          categoryName: p.category && p.category.name ? p.category.name : null
        });
        addedFromMiAnLien++;
      }
    }
    console.log('Added external templates from CategoryMiAnLien.json:', addedFromMiAnLien);
  }
}


// owners: users with role containing 'shop_owner'
const shopOwners = (dacnUsers || []).filter(u => (u.roles||u.role||'').toString().toLowerCase().includes('shop_owner') || (Array.isArray(u.roles) && u.roles.map(r=>r.toLowerCase()).includes('shop_owner')));
if(shopOwners.length===0){ console.warn('No shop_owner users found; owners will be random users.'); }
const ownersPool = shopOwners.length ? shopOwners : (dacnUsers||[]);

// generation config
const TARGET = 400;
const MAX_USES_PER_TEMPLATE = 1; // prefer single use
const MAX_AUG_PER_TEMPLATE = 20; // augmentation variants per template (external preferred)
const AUG_SUFFIXES = [' - 500g',' - 1kg',' - gói 250g',' (tươi)',' (loại A)',' (loại B)',' - hộp 200g',' - nhỏ',' (cao cấp)'];

const products = [];
const templateUses = new Map();
const generatedKeys = new Set();
let attempts = 0;
const MAX_ATTEMPTS = 30000;
let externalUsed = 0;
let dacnUsed = 0;
let augmentedCount = 0;

function generateSequential(list, allowAugmentation=false, poolName='pool'){
  // deterministic generation: iterate through templates and produce base + augmentation variants
  for(const t of list){
    if(products.length >= TARGET) break;
    const tplKey = t.sourceType + '|' + (t.sourceId || `${t.name}|${t.price}`);
    const used = templateUses.get(tplKey) || 0;

    // base variant
    if(used < MAX_USES_PER_TEMPLATE){
      const mappedCat = findDacnCategoryByName(t.categoryName || t.name) || (dacnCategories.filter(c=>c.level===0)[0] || null);
      const owner = pick(ownersPool);
      const images = (t.images && t.images.length) ? t.images.slice() : (t.img? [t.img] : []);
    if(images.length===0){
      // try sample image from DACN products in same mapped category
      const catOid = mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null);
      const samples = catOid ? (dacnProductsByCategory.get(catOid) || []) : [];
      if(samples.length){ const s = pick(samples); if(Array.isArray(s.images) && s.images.length) images.push(s.images[0]); }
    }
      const name = t.name;
      const price = Number(t.price);
      const prodKey = t.sourceId ? (t.sourceType+'|'+t.sourceId+'|'+(name||'').toLowerCase()) : `${(name||'').toLowerCase()}|${price}|${mappedCat && mappedCat._id && mappedCat._id.$oid? mappedCat._id.$oid : mappedCat && mappedCat.slug}`;
      if(!generatedKeys.has(prodKey)){
        const product = { _id:{ $oid: makeOid() }, name, category:{ $oid: mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null) }, owner: owner && owner._id?owner._id:owner, price, unit:t.unit||'kg', description:t.description||t.name, images, inStock:true, stockQuantity:rand(50,1000), tags:[], rating:0, reviewCount:0, createdAt:{$date:new Date().toISOString()}, updatedAt:{$date:new Date().toISOString()}, __v:0, sold: rand(0,20), source:{type:t.sourceType, id:t.sourceId} };
        products.push(product);
        generatedKeys.add(prodKey);
        templateUses.set(tplKey, used+1);
        if(t.sourceType === 'external_category') externalUsed++; else dacnUsed++;
      }
    }

    // augmentation variants
    if(allowAugmentation){
      let augCount = templateUses.get(tplKey + '|aug') || 0;
      while(products.length < TARGET && augCount < MAX_AUG_PER_TEMPLATE){
        const suffix = AUG_SUFFIXES[augCount % AUG_SUFFIXES.length];
        const name = `${t.name}${suffix}`;
        const priceDeltaPercent = pick([-10,-8,-5,0,5,8,10]);
        const price = Math.max(1, Math.round(Number(t.price) * (1 + priceDeltaPercent/100)));
        const mappedCat = findDacnCategoryByName(t.categoryName || t.name) || (dacnCategories.filter(c=>c.level===0)[0] || null);
        const owner = pick(ownersPool);
        const images = (t.images && t.images.length) ? t.images.slice() : [];
        if(images.length===0){ const m = menuItems.find(mi => mi.name && (t.name||'').toLowerCase().includes(mi.name.toLowerCase()) ); if(m && m.img) images.push(m.img); }
        const prodKey = t.sourceId ? (t.sourceType+'|'+t.sourceId+'|'+(name||'').toLowerCase()) : `${(name||'').toLowerCase()}|${price}|${mappedCat && mappedCat._id && mappedCat._id.$oid? mappedCat._id.$oid : mappedCat && mappedCat.slug}`;
        if(generatedKeys.has(prodKey)) { augCount++; continue; }
        const product = { _id:{ $oid: makeOid() }, name, category:{ $oid: mappedCat && mappedCat._id && mappedCat._id.$oid ? mappedCat._id.$oid : (mappedCat && mappedCat.slug ? mappedCat.slug : null) }, owner: owner && owner._id?owner._id:owner, price, unit:t.unit||'kg', description:(t.description||t.name) + ' ' + suffix.replace(/[()]/g,''), images, inStock:true, stockQuantity:rand(50,1000), tags:[], rating:0, reviewCount:0, createdAt:{$date:new Date().toISOString()}, updatedAt:{$date:new Date().toISOString()}, __v:0, sold: rand(0,20), source:{type:t.sourceType, id:t.sourceId} };
        products.push(product);
        generatedKeys.add(prodKey);
        augCount++;
        templateUses.set(tplKey + '|aug', augCount);
        augmentedCount++;
        if(t.sourceType === 'external_category') externalUsed++; else dacnUsed++;
      }
    }

    if(products.length >= TARGET) break;
  }
}

console.log('External templates available:', externalTemplates.length, 'DACN templates available:', dacnTemplates.length);
// 1) produce from external templates (base + augmentation sequentially)
console.log('Generating from external templates (sequential) — augmentation DISABLED');
generateSequential(externalTemplates, false, 'external');
// fallback to dacn templates (NO augmentation)
if(products.length < TARGET){ console.log('Falling back to DAChuyenNganh templates sequentially (NO augmentation)'); generateSequential(dacnTemplates, false, 'dacn'); }

// final dedupe
const seen = new Set();
const uniq = [];
for(const p of products){ const key = p.source && p.source.id ? (p.source.type+'|'+p.source.id+'|'+(p.name||'').toLowerCase()) : `${(p.name||'').toLowerCase()}|${p.price}|${p.category && p.category.$oid? p.category.$oid : p.category}`; if(!seen.has(key)){ seen.add(key); uniq.push(p); }}

console.log('Generated total (raw):', products.length, 'unique after dedupe:', uniq.length, 'externalUsed:', externalUsed, 'dacnUsed:', dacnUsed, 'augmented:', augmentedCount);

console.log('Template usage (non-zero):');
for(const [k,v] of templateUses.entries()){ if(v>0) console.log(k, v); }

fs.writeFileSync(path.join(OUT,'NewProduct.products.json'), JSON.stringify(products, null, 2), 'utf8');
fs.writeFileSync(path.join(OUT,'NewProduct.products.dedup.json'), JSON.stringify(uniq, null, 2), 'utf8');
console.log('Wrote outputs ->', path.join(OUT,'NewProduct.products.json'), path.join(OUT,'NewProduct.products.dedup.json'));
