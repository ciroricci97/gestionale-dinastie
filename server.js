const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const DATA = path.join(process.env.DATA_DIR || __dirname, 'data.json');
const DATABASE_URL = process.env.DATABASE_URL || '';
const DYNASTIES = [
 {id:'angeli',name:'Angeli',admin:'Lucifer',materials:['Piuma celeste','Luce pura','Essenza angelica']},
 {id:'angeli-ombra',name:"Angeli d'ombra",admin:'Lucifer',materials:["Piuma d'ombra",'Essenza crepuscolare','Polvere lunare']},
 {id:'demoni',name:'Demoni',admin:'Lucifer',materials:['Zolfo infernale','Corno demoniaco','Anima dannata']},
 {id:'vampiri',name:'Vampiri',admin:'Alucard',materials:['Sangue antico','Sangue di neonato','Essenza vampirica']},
 {id:'ghoul',name:'Ghoul',admin:'Krazul Mortorex',materials:['Siero ghoul','Organo mutato','Carne rigenerante']},
 {id:'necromanti',name:'Necromanti',admin:'Midnight',materials:['Polvere di tomba','Essenza spiritica','Osso rituale']},
 {id:'draghi',name:'Draghi',admin:'ALDUIN',materials:['Scaglia di drago','Fuoco draconico','Cristallo elementale']},
 {id:'lycan',name:'Lycan',admin:'FENRATH',materials:['Pelliccia lunare','Zanna di lupo','Essenza ferina']},
 {id:'cyborg',name:'Cyborg',admin:'VEX-9',materials:['Circuito avanzato','Nucleo energetico','Lega sintetica']}
];

// Materiali dinastici e cibi/bevande dettati da Ciro. Ogni item del
// catalogo si vende, deposita e preleva allo stesso modo, a 30 al pezzo.
const DYNASTY_MATERIALS = {
  vampiri: ['Carbonio'],
  demoni: ['Papavero'],
  lycan: ['Ephedra']
};
const DYNASTY_FOODS = {
  angeli: [['Luce antica', 'Cibo'], ['Fonte pura', 'Bevanda']],
  'angeli-ombra': [['Cenere', 'Cibo'], ['Acqua torbita', 'Bevanda']],
  demoni: [['Cuore dannato', 'Cibo'], ['Nettare del supplizio', 'Bevanda']],
  vampiri: [['Crepuscolo', 'Cibo'], ['Sangue antico', 'Bevanda']],
  ghoul: [['Fegato decomposto', 'Cibo'], ['Putris', 'Bevanda']],
  necromanti: [['Ricciarelli', 'Cibo'], ['Linfa di fata', 'Bevanda']],
  draghi: [['Lava', 'Cibo'], ['Fiamma antica', 'Bevanda']],
  lycan: [["Stufato d'ossa", 'Cibo'], ['Birra', 'Bevanda']],
  cyborg: [['Cavi elettrici', 'Cibo'], ['Olio di motore', 'Bevanda']]
};

// Item del deposito visibili ai player in ogni dinastia, oltre ai materiali
// propri della dinastia: monete, maschere e armi del sistema NIGHTFALL.
function depositItems(d) {
  const items = [
    { name: 'Monete dinastiche (' + d.name + ')', category: '🪙 Monete', note: 'Da dare agli umani dopo aver raccontato la storia della dinastia' },
    { name: 'Moneta normale (giocatori)', category: '🪙 Monete', note: 'Moneta normale dei giocatori' },
    { name: 'Maschera gas e radioattiva', category: '😷 Protezione', note: 'Per le zone gas e radioattive' },
    { name: 'Propital (siringhe anti infezione)', category: '💉 Medico', note: 'Siringhe anti infezione' },
    { name: 'Arma base (rami, arbusti, sassi)', category: '⚔️ Armi', note: 'Costruibile dai player per potersi sempre muovere' },
    { name: 'Arma della stirpe (' + d.name + ')', category: '⚔️ Armi', note: 'Arma propria della dinastia' },
    ...['Rame','Ferro','Oro','Argento','Piombo','Zinco','Metallo','Diamanti'].map(m => ({ name: m, category: '⛏️ Materiali base raccoglibili', note: '' })),
    ...(DYNASTY_MATERIALS[d.id] || []).map(m => ({ name: m, category: '✨ Materiali dinastici', note: '' })),
    ...(DYNASTY_FOODS[d.id] || []).map(([name, kind]) => ({ name, category: '🍽️ Cibi dinastici', note: kind })),
    ...d.materials.map(m => ({ name: m, category: '📦 Materiali dinastia', note: '' }))
  ];
  // Niente doppioni con lo stesso nome: Sangue antico è già un materiale
  // dei Vampiri e resta una sola riga, con la stessa giacenza.
  const seen = new Set();
  return items.filter(i => !seen.has(i.name) && seen.add(i.name));
}
DYNASTIES.forEach(d => {
  d.items = depositItems(d);
  d.materials = d.items.map(i => i.name);
});

let db = { users: [], movements: [], sessions: {} };
let pool = null;
const storageMode = DATABASE_URL ? 'postgres' : 'file';

function normalizeDb(value) {
  const d = value && typeof value === 'object' ? value : {};
  return {
    users: Array.isArray(d.users) ? d.users : [],
    movements: Array.isArray(d.movements) ? d.movements : [],
    sessions: d.sessions && typeof d.sessions === 'object' ? d.sessions : {}
  };
}

async function initStorage() {
  if (!DATABASE_URL) {
    try { db = normalizeDb(JSON.parse(fs.readFileSync(DATA, 'utf8'))); } catch (e) { db = normalizeDb(null); }
    console.log('Storage: file locale ' + DATA + ' (nessun DATABASE_URL)');
    return;
  }
  const { Pool } = require('pg');
  // Render: URL interno (host senza dominio) = niente SSL; URL esterno *.render.com = SSL.
  const needsSsl = /render\.com/.test(DATABASE_URL) || /sslmode=require/.test(DATABASE_URL) || process.env.PGSSLMODE === 'require';
  pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: needsSsl ? { rejectUnauthorized: false } : false,
    max: 5,
    connectionTimeoutMillis: 10000
  });
  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await pool.query('CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())');
      const r = await pool.query('SELECT data FROM app_state WHERE id = 1');
      if (r.rows.length) {
        db = normalizeDb(r.rows[0].data);
      } else {
        // Prima volta su Postgres: importa eventuale data.json esistente, poi salva su DB.
        try { db = normalizeDb(JSON.parse(fs.readFileSync(DATA, 'utf8'))); } catch (e) { db = normalizeDb(null); }
        await persist();
      }
      console.log('Storage: Postgres (DATABASE_URL) — utenti: ' + db.users.length + ', movimenti: ' + db.movements.length);
      return;
    } catch (e) {
      lastErr = e;
      console.error('Postgres tentativo ' + attempt + '/5 fallito: ' + e.message);
      await new Promise(r => setTimeout(r, 2000 * attempt));
    }
  }
  // DATABASE_URL presente ma DB irraggiungibile: meglio non partire che
  // ricadere sul file effimero e perdere account/movimenti in silenzio.
  throw lastErr;
}

async function persist() {
  if (pool) {
    await pool.query(
      'INSERT INTO app_state (id, data, updated_at) VALUES (1, $1::jsonb, now()) ' +
      'ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
      [JSON.stringify(db)]
    );
  } else {
    fs.writeFileSync(DATA, JSON.stringify(db, null, 2));
  }
}

// Salvataggi in coda: mai due scritture contemporanee che si sovrascrivono.
let saveQueue = Promise.resolve();
function save() {
  const run = saveQueue.then(persist, persist);
  saveQueue = run.catch(e => console.error('Errore salvataggio: ' + e.message));
  return run;
}

const hash = p => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(p, s, 64).toString('hex'); };
const verify = (p, h) => {
  try {
    const [s, x] = String(h).split(':');
    const expected = Buffer.from(x, 'hex');
    const actual = crypto.scryptSync(p, s, 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (e) { return false; }
};
function send(res, code, obj, headers = {}) { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); }
function body(req) { return new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); }); }
function user(req) { const c = (req.headers.cookie || '').match(/sid=([^;]+)/); if (!c) return null; const id = db.sessions[c[1]]; return db.users.find(u => u.id === id) || null; }
function pub(u) { return u ? { id: u.id, name: u.name, dynasty: u.dynasty, role: u.role } : null; }

// Giacenza per dinastia: TUTTI gli item del catalogo (anche a quantità 0,
// così i player vedono cosa deve esserci in deposito, es. le monete
// dinastiche) + eventuali item liberi depositati. Il gestore vede tutte
// le dinastie, un player solo la propria.
function buildDeposits(u) {
  const stock = {};
  db.movements.forEach(m => {
    if (m.type === 'deposit' || m.type === 'withdraw') {
      const k = m.dynasty + '|' + m.material;
      stock[k] = (stock[k] || 0) + (m.type === 'deposit' ? m.qty : -m.qty);
    }
  });
  const visible = u.role === 'owner' ? DYNASTIES : DYNASTIES.filter(d => d.id === u.dynasty);
  const deposits = visible.map(d => {
    const items = d.items.map(i => ({ ...i, qty: stock[d.id + '|' + i.name] || 0 }));
    const known = new Set(d.items.map(i => i.name));
    Object.keys(stock)
      .filter(k => k.startsWith(d.id + '|') && !known.has(k.slice(d.id.length + 1)))
      .forEach(k => items.push({ name: k.slice(d.id.length + 1), category: '📦 Altri item', note: '', qty: stock[k] }));
    return {
      id: d.id, name: d.name, admin: d.admin, items,
      totalQty: items.reduce((s, i) => s + Math.max(0, i.qty), 0),
      presentCount: items.filter(i => i.qty > 0).length
    };
  });
  const visibleStock = {};
  visible.forEach(d => Object.keys(stock).filter(k => k.startsWith(d.id + '|')).forEach(k => { visibleStock[k] = stock[k]; }));
  return { deposits, stock: visibleStock };
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/' || url.pathname === '/index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html'))); }
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, storage: storageMode, users: db.users.length, movements: db.movements.length });
    if (url.pathname === '/api/dynasties') return send(res, 200, { dynasties: DYNASTIES });
    if (url.pathname === '/api/me') return send(res, 200, { user: pub(user(req)), dynasties: DYNASTIES });
    if (url.pathname === '/api/register' && req.method === 'POST') {
      const b = await body(req); const name = String(b.name || '').trim(), pass = String(b.password || ''), dyn = b.dynasty;
      if (name.length < 2 || pass.length < 4) return send(res, 400, { error: 'Nome min 2, password min 4' });
      if (!DYNASTIES.find(d => d.id === dyn)) return send(res, 400, { error: 'Dinastia non valida' });
      if (db.users.find(u => u.name.toLowerCase() === name.toLowerCase())) return send(res, 409, { error: 'Nome già registrato' });
      const u = { id: Date.now(), name, password: hash(pass), dynasty: dyn, role: db.users.length === 0 ? 'owner' : 'player' };
      db.users.push(u);
      const sid = crypto.randomBytes(32).toString('hex'); db.sessions[sid] = u.id; await save();
      return send(res, 201, { user: pub(u) }, { 'Set-Cookie': `sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000` });
    }
    if (url.pathname === '/api/login' && req.method === 'POST') {
      const b = await body(req); const u = db.users.find(x => x.name.toLowerCase() === String(b.name || '').trim().toLowerCase());
      if (!u || !verify(String(b.password || ''), u.password)) return send(res, 401, { error: 'Nome o password sbagliati' });
      const sid = crypto.randomBytes(32).toString('hex'); db.sessions[sid] = u.id; await save();
      return send(res, 200, { user: pub(u) }, { 'Set-Cookie': `sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000` });
    }
    if (url.pathname === '/api/logout' && req.method === 'POST') {
      const c = (req.headers.cookie || '').match(/sid=([^;]+)/); if (c) delete db.sessions[c[1]]; await save();
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; Path=/; Max-Age=0' });
    }
    const u = user(req); if (!u) return send(res, 401, { error: 'Accedi prima' });
    if (url.pathname === '/api/movements' && req.method === 'GET') {
      const list = db.movements.filter(m => u.role === 'owner' || m.dynasty === u.dynasty).slice().reverse();
      const { deposits, stock } = buildDeposits(u);
      return send(res, 200, { movements: list, deposits, stock, users: db.users.map(pub) });
    }
    if (url.pathname === '/api/movements' && req.method === 'POST') {
      const b = await body(req);
      const type = b.type, qty = parseInt(b.qty), material = String(b.material || '').trim();
      const dynasty = u.role === 'owner' ? (b.dynasty || u.dynasty) : u.dynasty;
      if (!['sale', 'deposit', 'withdraw'].includes(type) || !material || !(qty > 0)) return send(res, 400, { error: 'Dati non validi' });
      if (!DYNASTIES.find(d => d.id === dynasty)) return send(res, 400, { error: 'Dinastia non valida' });
      if (type === 'withdraw') { let s = 0; db.movements.forEach(m => { if (m.dynasty === dynasty && m.material === material) { if (m.type === 'deposit') s += m.qty; if (m.type === 'withdraw') s -= m.qty; } }); if (qty > s) return send(res, 400, { error: 'Giacenza insufficiente: ' + s }); }
      const m = { id: Date.now(), userId: u.id, userName: u.name, dynasty, type, material, qty, date: new Date().toISOString() };
      if (type === 'sale') { m.price = 30; m.total = qty * 30; m.playerShare = Math.round(m.total * 0.4); m.dynastyShare = m.total - m.playerShare; m.toDeliver = m.dynastyShare; }
      db.movements.push(m); await save(); return send(res, 201, { movement: m });
    }
    if (url.pathname.startsWith('/api/movements/') && req.method === 'DELETE') {
      const id = +url.pathname.split('/').pop(); const i = db.movements.findIndex(m => m.id === id);
      if (i < 0) return send(res, 404, { error: 'Non trovato' });
      if (u.role !== 'owner' && db.movements[i].userId !== u.id) return send(res, 403, { error: 'Non puoi' });
      db.movements.splice(i, 1); await save(); return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Errore interno, riprova' });
  }
});

initStorage()
  .then(() => server.listen(PORT, () => console.log('Gestionale Dinastie su porta ' + PORT + ' (storage: ' + storageMode + ')')))
  .catch(e => { console.error('Avvio fallito: ' + e.message); process.exit(1); });
