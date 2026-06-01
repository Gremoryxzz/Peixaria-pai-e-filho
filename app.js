/* =============================================
   PEIXARIA PAI E FILHO — app.js
   v3 — IndexedDB + Histórico + Limpar Pedidos
   ============================================= */

/* ─────────────────────────────────────────────
   IndexedDB — banco de dados principal
   Stores: produtos (com imagens), pedidos, meta
   ───────────────────────────────────────────── */
const IDB = (() => {
  const DB_NAME    = 'peixariaDB';
  const DB_VERSION = 1;
  let _db = null;

  function open() {
    return new Promise((res, rej) => {
      if (_db) return res(_db);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('produtos'))
          db.createObjectStore('produtos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('pedidos'))
          db.createObjectStore('pedidos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta'))
          db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess  = e => { _db = e.target.result; res(_db); };
      req.onerror    = e => rej(e.target.error);
    });
  }

  function tx(store, mode, fn) {
    return open().then(db => {
      return new Promise((res, rej) => {
        const t  = db.transaction(store, mode);
        const s  = t.objectStore(store);
        const r  = fn(s);
        r.onsuccess = e => res(e.target.result);
        r.onerror   = e => rej(e.target.error);
      });
    });
  }

  function getAll(store) {
    return open().then(db => new Promise((res, rej) => {
      const t   = db.transaction(store, 'readonly');
      const s   = t.objectStore(store);
      const req = s.getAll();
      req.onsuccess = e => res(e.target.result);
      req.onerror   = e => rej(e.target.error);
    }));
  }

  function putAll(store, items) {
    return open().then(db => new Promise((res, rej) => {
      const t = db.transaction(store, 'readwrite');
      const s = t.objectStore(store);
      items.forEach(item => s.put(item));
      t.oncomplete = () => res();
      t.onerror    = e => rej(e.target.error);
    }));
  }

  function clearStore(store) {
    return open().then(db => new Promise((res, rej) => {
      const t   = db.transaction(store, 'readwrite');
      const req = t.objectStore(store).clear();
      req.onsuccess = () => res();
      req.onerror   = e => rej(e.target.error);
    }));
  }

  function getMeta(key) {
    return open().then(db => new Promise((res, rej) => {
      const t   = db.transaction('meta', 'readonly');
      const req = t.objectStore('meta').get(key);
      req.onsuccess = e => res(e.target.result ? e.target.result.value : null);
      req.onerror   = e => rej(e.target.error);
    }));
  }

  function setMeta(key, value) {
    return open().then(db => new Promise((res, rej) => {
      const t   = db.transaction('meta', 'readwrite');
      const req = t.objectStore('meta').put({ key, value });
      req.onsuccess = () => res();
      req.onerror   = e => rej(e.target.error);
    }));
  }

  return { open, getAll, putAll, clearStore, getMeta, setMeta };
})();

/* ─────────────────────────────────────────────
   Migração: localStorage → IndexedDB (1ª vez)
   ───────────────────────────────────────────── */
async function migrateFromLocalStorage() {
  const migrated = await IDB.getMeta('migrated');
  if (migrated) return false;

  const rawP = localStorage.getItem('peixaria_produtos');
  const rawO = localStorage.getItem('peixaria_pedidos');
  const rawC = localStorage.getItem('peixaria_count');

  if (rawP) {
    const prods = JSON.parse(rawP);
    await IDB.putAll('produtos', prods);
  }
  if (rawO) {
    const peds = JSON.parse(rawO).map(p => ({ ...p, hora: new Date(p.hora).toISOString() }));
    await IDB.putAll('pedidos', peds);
  }
  if (rawC) {
    await IDB.setMeta('pedidoCount', parseInt(rawC));
  }
  await IDB.setMeta('migrated', true);
  return true;
}

/* ─────────────────────────────────────────────
   DEFAULT PRODUCTS
   ───────────────────────────────────────────── */
const DEFAULT_PRODUTOS = [
  { id:1, nome:'Tilápia',   cat:'Peixes',        preco:22, unit:'kg',  estoque:12, min:3, desc:'Fresca do dia, inteira ou em filé', img:null, emoji:'🐟' },
  { id:2, nome:'Camarão',   cat:'Frutos do Mar', preco:48, unit:'kg',  estoque:5,  min:2, desc:'Camarão rosa fresco, limpo',         img:null, emoji:'🦐' },
  { id:3, nome:'Pescada',   cat:'Peixes',        preco:28, unit:'kg',  estoque:8,  min:2, desc:'Posta ou inteira, bem fresca',        img:null, emoji:'🐠' },
  { id:4, nome:'Badejo',    cat:'Peixes',        preco:55, unit:'kg',  estoque:4,  min:1, desc:'Peixe nobre, sabor suave',            img:null, emoji:'🐡' },
  { id:5, nome:'Lula',      cat:'Frutos do Mar', preco:35, unit:'kg',  estoque:0,  min:2, desc:'Lula fresca, já limpa',               img:null, emoji:'🦑' },
  { id:6, nome:'Lagosta',   cat:'Frutos do Mar', preco:85, unit:'un',  estoque:2,  min:1, desc:'Lagosta inteira viva',                img:null, emoji:'🦞' },
  { id:7, nome:'Polvo',     cat:'Frutos do Mar', preco:42, unit:'kg',  estoque:3,  min:1, desc:'Polvo fresquinho',                    img:null, emoji:'🐙' },
  { id:8, nome:'Mariscos',  cat:'Frutos do Mar', preco:18, unit:'kg',  estoque:10, min:3, desc:'Mariscos do dia, já cozidos',         img:null, emoji:'🐚' },
];

/* ─────────────────────────────────────────────
   STATE (em memória — fonte da verdade)
   ───────────────────────────────────────────── */
const S = {
  produtos:    [],
  pedidos:     [],
  carrinho:    [],
  pedidoCount: 0,
  nextId:      1,
  catFilter:   'Todos',
  pFilter:     'todos',
  prodCatFilter: 'Todos',
  hFilter:     'todos',   // histórico filter
  hSearch:     '',
  editId:      null,
  newImg:      null,
  payMethod:   'dinheiro',
  admPay:      'dinheiro',
  deliveryMode:'retirada',
  taxaEntrega: 5.00,
  deliveryAtivo: true,
  _modalPedidoId: null,
  _authToken:     null,
};

/* ─────────────────────────────────────────────
   PERSIST — salva tudo no IndexedDB
   ───────────────────────────────────────────── */
async function persist() {
  await IDB.putAll('produtos', S.produtos);
  const peds = S.pedidos.map(p => ({ ...p, hora: p.hora instanceof Date ? p.hora.toISOString() : p.hora }));
  await IDB.clearStore('pedidos');
  await IDB.putAll('pedidos', peds);
  await IDB.setMeta('pedidoCount', S.pedidoCount);
  await IDB.setMeta('deliveryAtivo', S.deliveryAtivo);
}

/* ─────────────────────────────────────────────
   HELPERS
   ───────────────────────────────────────────── */
const fmt   = v => 'R$ ' + v.toFixed(2).replace('.', ',');
const fmtK  = v => v >= 1000 ? 'R$' + (v / 1000).toFixed(1) + 'k' : 'R$' + v.toFixed(0);
const padId = n => '#' + String(n).padStart(3, '0');
const fmtDate = d => new Date(d).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit', year:'numeric' });
const fmtTime = d => new Date(d).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
const fmtDateTime = d => fmtDate(d) + ' ' + fmtTime(d);

/* ─────────────────────────────────────────────
   TOAST
   ───────────────────────────────────────────── */
function toast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast ' + type;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 3000);
}

/* ─────────────────────────────────────────────
   SCREEN SWITCH
   ───────────────────────────────────────────── */
function showScreen(s) {
  document.querySelectorAll('.screen').forEach(x => x.classList.remove('active'));
  document.getElementById('screen-' + s).classList.add('active');
}

/* =============================================
   SUPABASE — configuração
   Substitua os placeholders abaixo pelos seus
   valores em: supabase.com → Settings → API
   ============================================= */
const SUPABASE_URL  = 'https://fytozfrltvwfjymjszez.supabase.co';
const SUPABASE_KEY  = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ5dG96ZnJsdHZ3Zmp5bWpzemV6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAyNzI2NTcsImV4cCI6MjA5NTg0ODY1N30.oo1pz3BfjA5Tp-ITufFfvhcaVgEj3HcQzKuF7QG4Jns';

async function supabaseSignIn(email, password) {
  const res  = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY },
    body:    JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.msg || 'Credenciais inválidas');
  return data; // { access_token, user, ... }
}

async function supabaseSignOut(token) {
  await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
    method:  'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'apikey': SUPABASE_KEY },
  });
}

/* =============================================
   AUTH
   ============================================= */
function openAdminLogin() {
  document.getElementById('admin-login-overlay').classList.add('open');
  document.getElementById('adm-user').focus();
}
function closeAdminLogin() {
  document.getElementById('admin-login-overlay').classList.remove('open');
}

async function loginAdmin() {
  const email = document.getElementById('adm-user').value.trim();
  const pass  = document.getElementById('adm-pass').value;
  const errEl = document.getElementById('adm-err');
  const btn   = document.querySelector('.login-btn');

  if (!email || !pass) {
    errEl.textContent = 'Preencha o e-mail e a senha.';
    errEl.style.display = 'block';
    return;
  }

  // Feedback visual de carregamento
  btn.disabled    = true;
  btn.textContent = 'Entrando…';
  errEl.style.display = 'none';

  try {
    const session = await supabaseSignIn(email, pass);
    S._authToken  = session.access_token;

    btn.disabled    = false;
    btn.textContent = 'Entrar no painel →';
    closeAdminLogin();
    showScreen('admin');
    syncAdminLogo();
    renderDashboard();
    document.getElementById('admin-date').textContent =
      new Date().toLocaleDateString('pt-BR', { weekday:'long', day:'2-digit', month:'long' });
  } catch (err) {
    btn.disabled    = false;
    btn.textContent = 'Entrar no painel →';
    errEl.textContent   = err.message;
    errEl.style.display = 'block';
  }
}

function enterStore() {
  showScreen('store');
  syncStoreLogo();
  storeTab('cardapio');
}

async function logout() {
  if (S._authToken) {
    await supabaseSignOut(S._authToken).catch(() => {});
    S._authToken = null;
  }
  document.getElementById('adm-user').value = '';
  document.getElementById('adm-pass').value = '';
  enterStore();
}
function syncStoreLogo() { /* logo definida no HTML */ }
function syncAdminLogo() { /* logo definida no HTML */ }

/* =============================================
   STORE — TABS
   ============================================= */
function storeTab(tab, btn) {
  ['cardapio','carrinho','acompanhar','localizacao'].forEach(t => {
    document.getElementById('sv-' + t).style.display = t === tab ? 'block' : 'none';
  });
  document.querySelectorAll('.s-tab').forEach(x => x.classList.remove('active'));
  if (btn) btn.classList.add('active');
  else {
    const idx = { cardapio:0, carrinho:1, acompanhar:2, localizacao:3 }[tab];
    document.querySelectorAll('.s-tab')[idx]?.classList.add('active');
  }
  if (tab === 'cardapio')   renderProdutos();
  if (tab === 'carrinho')   renderCarrinho();
  if (tab === 'acompanhar') renderTrack();
}

/* =============================================
   STORE — CARDÁPIO
   ============================================= */
function renderProdutos() {
  const cats = ['Todos', ...new Set(S.produtos.map(p => p.cat))];
  const cf = document.getElementById('cat-filter');
  cf.innerHTML = '';
  cats.forEach(c => {
    const b = document.createElement('button');
    b.className = 'cat-btn' + (c === S.catFilter ? ' active' : '');
    b.textContent = c;
    b.onclick = () => { S.catFilter = c; renderProdutos(); };
    cf.appendChild(b);
  });

  const g = document.getElementById('products-grid');
  g.innerHTML = '';
  const list = S.catFilter === 'Todos'
    ? S.produtos.filter(p => p.ativo !== false)
    : S.produtos.filter(p => p.cat === S.catFilter && p.ativo !== false);

  if (!list.length) {
    g.innerHTML = '<div class="empty-box" style="grid-column:1/-1"><i class="ti ti-fish"></i><p>Nenhum produto nesta categoria</p></div>';
    return;
  }

  list.forEach(p => {
    const sem = p.estoque <= 0;
    const low = p.estoque > 0 && p.estoque <= p.min;
    const d = document.createElement('div');
    d.className = 'prod-card';
    const imgC = p.img
      ? `<img src="${p.img}" alt="${p.nome}"/>`
      : `<span style="font-size:52px">${p.emoji}</span>`;
    d.innerHTML = `
      <div class="prod-img">
        ${imgC}
        ${sem ? '<div class="prod-sold-out">⚠ Esgotado</div>' : ''}
      </div>
      <div class="prod-body">
        <div class="prod-cat-tag">${p.cat}</div>
        <div class="prod-name">${p.nome}</div>
        <div class="prod-desc">${p.desc}</div>
        <div class="prod-foot">
          <div class="prod-price">${fmt(p.preco)} <span class="prod-unit">/ ${p.unit}</span></div>
          <button class="prod-add" ${sem ? 'disabled' : ''} onclick="addCart(${p.id})" aria-label="Adicionar ${p.nome}">
            <i class="ti ti-plus" style="font-size:16px"></i>
          </button>
        </div>
        ${low ? `<div class="low-stock"><i class="ti ti-alert-circle" style="font-size:11px"></i> Últimas unidades!</div>` : ''}
      </div>`;
    g.appendChild(d);
  });
}

/* =============================================
   STORE — CARRINHO
   ============================================= */
function addCart(id) {
  const p = S.produtos.find(x => x.id === id);
  if (!p || p.estoque <= 0) return;
  const ex = S.carrinho.find(x => x.id === id);
  if (ex) ex.qty++;
  else S.carrinho.push({ ...p, qty: 1 });
  updateCartBadge();
  toast('🐟 ' + p.nome + ' adicionado!', 'success');
}

function updateCartBadge() {
  const total = S.carrinho.reduce((s, x) => s + x.qty, 0);
  const b = document.getElementById('s-cart-count');
  b.style.display = total > 0 ? 'flex' : 'none';
  b.textContent = total;
}

function renderCarrinho() {
  const cEmpty = document.getElementById('cart-empty');
  const cFull  = document.getElementById('cart-full');
  if (!S.carrinho.length) {
    cEmpty.style.display = 'block';
    cFull.style.display  = 'none';
    return;
  }
  cEmpty.style.display = 'none';
  cFull.style.display  = 'block';
  renderDeliveryOptions();
  renderPayInfoPanel(S.payMethod);

  const list = document.getElementById('cart-list');
  list.innerHTML = '';
  let sub = 0;
  S.carrinho.forEach((item, i) => {
    const itemSub = item.preco * item.qty;
    sub += itemSub;
    const d = document.createElement('div');
    d.className = 'cart-item';
    const imgC = item.img ? `<img src="${item.img}" alt="${item.nome}"/>` : `<span>${item.emoji}</span>`;
    d.innerHTML = `
      <div class="ci-img">${imgC}</div>
      <div class="ci-info">
        <div class="ci-name">${item.nome}</div>
        <div class="ci-price">${fmt(item.preco)} / ${item.unit}</div>
        <div class="qty-row">
          <button class="q-btn" onclick="chgQty(${i},-1)">−</button>
          <span class="q-n">${item.qty}</span>
          <button class="q-btn" onclick="chgQty(${i},1)">+</button>
        </div>
      </div>
      <div class="ci-sub">${fmt(itemSub)}</div>
      <button class="ci-del" onclick="rmCart(${i})" aria-label="Remover"><i class="ti ti-trash"></i></button>`;
    list.appendChild(d);
  });
  updateOrderSummary(sub);
}

function chgQty(i, d) {
  S.carrinho[i].qty += d;
  if (S.carrinho[i].qty <= 0) S.carrinho.splice(i, 1);
  updateCartBadge();
  renderCarrinho();
}
function rmCart(i) {
  S.carrinho.splice(i, 1);
  updateCartBadge();
  renderCarrinho();
}
function updateOrderSummary(sub) {
  if (sub === undefined) sub = S.carrinho.reduce((s, x) => s + x.preco * x.qty, 0);
  const taxa  = S.deliveryMode === 'entrega' ? S.taxaEntrega : 0;
  document.getElementById('os-sub').textContent      = fmt(sub);
  document.getElementById('os-delivery').textContent = taxa > 0 ? fmt(taxa) : 'Grátis';
  document.getElementById('os-total').textContent    = fmt(sub + taxa);
}

function renderDeliveryOptions() {
  const wrap = document.getElementById('delivery-options-wrap');
  if (!wrap) return;
  if (S.deliveryAtivo) {
    wrap.innerHTML = `
      <div class="delivery-toggle">
        <div class="dt-opt${S.deliveryMode === 'retirada' ? ' sel' : ''}" data-mode="retirada" onclick="setDelivery('retirada')">
          <span class="dt-icon">🏪</span>
          <div class="dt-label">Retirar na loja</div>
          <div class="dt-sub">Grátis · ~15 min</div>
        </div>
        <div class="dt-opt${S.deliveryMode === 'entrega' ? ' sel' : ''}" data-mode="entrega" onclick="setDelivery('entrega')">
          <span class="dt-icon">🛵</span>
          <div class="dt-label">Delivery</div>
          <div class="dt-sub">+ R$ 5,00</div>
        </div>
      </div>`;
  } else {
    // Força retirada quando delivery desativado
    S.deliveryMode = 'retirada';
    document.getElementById('addr-wrap').style.display = 'none';
    wrap.innerHTML = `
      <div class="delivery-toggle">
        <div class="dt-opt sel" data-mode="retirada">
          <span class="dt-icon">🏪</span>
          <div class="dt-label">Retirar na loja</div>
          <div class="dt-sub">Grátis · ~15 min</div>
        </div>
        <div class="dt-opt disabled" style="opacity:.45;cursor:not-allowed;pointer-events:none">
          <span class="dt-icon">🛵</span>
          <div class="dt-label">Delivery</div>
          <div class="dt-sub" style="color:var(--red)">Entregador indisponível hoje</div>
        </div>
      </div>`;
  }
}

function setDelivery(mode) {
  S.deliveryMode = mode;
  document.querySelectorAll('.dt-opt').forEach(x => x.classList.remove('sel'));
  document.querySelector(`.dt-opt[data-mode="${mode}"]`)?.classList.add('sel');
  document.getElementById('addr-wrap').style.display = mode === 'entrega' ? 'block' : 'none';
  updateOrderSummary();
}

async function toggleDelivery(ativo) {
  S.deliveryAtivo = ativo;
  await persist();
  // Atualiza card no admin
  const sub  = document.getElementById('dcc-sub');
  const stat = document.getElementById('dcc-status');
  const icon = document.getElementById('dcc-icon');
  const card = document.getElementById('delivery-control-card');
  if (ativo) {
    sub.textContent  = 'Disponível para os clientes';
    stat.textContent = 'Ativo';
    stat.style.color = 'var(--green)';
    icon.textContent = '🛵';
    card.classList.remove('dcc-off');
  } else {
    sub.textContent  = 'Clientes veem "Entregador indisponível hoje"';
    stat.textContent = 'Desativado';
    stat.style.color = 'var(--red)';
    icon.textContent = '🚫';
    card.classList.add('dcc-off');
  }
  toast(ativo ? '🛵 Delivery ativado!' : '🚫 Delivery desativado', ativo ? 'success' : 'error');
}

function selPay(el, m, ctx) {
  el.closest('.pay-methods').querySelectorAll('.pay-m').forEach(x => x.classList.remove('sel'));
  el.classList.add('sel');
  if (ctx === 'adm') {
    S.admPay = m;
    const tw = document.getElementById('troco-wrap');
    if (tw) tw.style.display = m === 'dinheiro' ? 'block' : 'none';
  } else {
    S.payMethod = m;
    renderPayInfoPanel(m);
  }
}

const PIX_KEY = '21973254935';

function renderPayInfoPanel(m) {
  const panel = document.getElementById('pay-info-panel');
  if (!panel) return;

  if (m === 'dinheiro') {
    panel.innerHTML = `
      <div class="pay-info-box pay-info-dinheiro">
        <span style="font-size:28px">💵</span>
        <div>
          <div style="font-weight:700;font-size:14px">Pague na loja</div>
          <div style="font-size:12px;color:var(--muted);margin-top:2px">Leve o dinheiro trocado na hora da retirada.</div>
        </div>
      </div>`;
    return;
  }

  if (m === 'pix') {
    const total = S.carrinho.reduce((s,x) => s + x.preco * x.qty, 0)
                + (S.deliveryMode === 'entrega' ? S.taxaEntrega : 0);
    panel.innerHTML = `
      <div class="pay-info-box pay-info-pix">
        <div class="pix-header">
          <span style="font-size:22px">📱</span>
          <div>
            <div style="font-weight:700;font-size:14px">Pague via PIX</div>
            <div style="font-size:12px;color:var(--muted)">Escaneie o QR code ou copie a chave</div>
          </div>
        </div>
        <div id="pix-qrcode-wrap" style="display:flex;justify-content:center;margin:12px 0"></div>
        <div class="pix-key-row">
          <span class="pix-key-label">Chave PIX</span>
          <div class="pix-key-val">
            <span id="pix-key-text">${PIX_KEY}</span>
            <button class="pix-copy-btn" onclick="copyPix()"><i class="ti ti-copy"></i> Copiar</button>
          </div>
        </div>
        <div style="text-align:center;font-size:13px;font-weight:700;color:var(--blue);margin-top:8px">
          Total: R$ ${total.toFixed(2).replace('.',',')}
        </div>
        <div style="font-size:11px;color:var(--muted);text-align:center;margin-top:4px">
          Após o pagamento, clique em "Confirmar pedido"
        </div>
      </div>`;
    // Gera QR code
    setTimeout(() => {
      const wrap = document.getElementById('pix-qrcode-wrap');
      if (wrap && window.QRCode) {
        wrap.innerHTML = '';
        new QRCode(wrap, {
          text: `00020126330014BR.GOV.BCB.PIX0111${PIX_KEY}52040000530398654${String(total.toFixed(2)).length.toString().padStart(2,'0')}${total.toFixed(2)}5802BR5924PEIXARIA PAI E FILHO6009BELFORD RO6304`,
          width: 160, height: 160,
          colorDark: '#0d2137', colorLight: '#ffffff',
          correctLevel: QRCode.CorrectLevel.M
        });
      }
    }, 100);
    return;
  }

  if (m === 'debito' || m === 'credito') {
    const label = m === 'debito' ? 'Débito' : 'Crédito';
    panel.innerHTML = `
      <div class="pay-info-box pay-info-card">
        <div class="card-header-row">
          <span style="font-size:22px">💳</span>
          <div>
            <div style="font-weight:700;font-size:14px">Cartão de ${label}</div>
            <div style="font-size:12px;color:var(--muted)">Dados para finalizar</div>
          </div>
        </div>
        <div class="card-form">
          <div class="form-f">
            <label>Número do cartão</label>
            <input type="text" id="card-num" placeholder="0000 0000 0000 0000" maxlength="19"
              oninput="fmtCardNum(this)" style="letter-spacing:2px;font-family:monospace;font-size:15px"/>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="form-f">
              <label>Validade</label>
              <input type="text" id="card-exp" placeholder="MM/AA" maxlength="5" oninput="fmtCardExp(this)"/>
            </div>
            <div class="form-f">
              <label>CVV</label>
              <input type="text" id="card-cvv" placeholder="123" maxlength="4" inputmode="numeric"/>
            </div>
          </div>
          <div class="form-f">
            <label>Nome no cartão</label>
            <input type="text" id="card-name" placeholder="NOME SOBRENOME" style="text-transform:uppercase"/>
          </div>
        </div>
        <div style="font-size:11px;color:var(--muted);text-align:center;margin-top:4px">
          🔒 Seus dados não são armazenados
        </div>
      </div>`;
    return;
  }
}

function copyPix() {
  navigator.clipboard.writeText(PIX_KEY).then(() => toast('✅ Chave PIX copiada!', 'success'));
}
function fmtCardNum(el) {
  let v = el.value.replace(/\D/g,'').substring(0,16);
  el.value = v.replace(/(.{4})/g,'$1 ').trim();
}
function fmtCardExp(el) {
  let v = el.value.replace(/\D/g,'').substring(0,4);
  if (v.length >= 3) v = v.substring(0,2) + '/' + v.substring(2);
  el.value = v;
}

/* ─── CONFIRMAR PEDIDO ─── */
async function confirmOrder() {
  const nome = document.getElementById('f-nome').value.trim();
  const tel  = document.getElementById('f-tel').value.trim();
  const obs  = document.getElementById('f-obs').value.trim();
  const addr = document.getElementById('f-addr')?.value.trim() || '';

  if (!nome)                                   { toast('Informe seu nome!', 'error'); return; }
  if (S.deliveryMode === 'entrega' && !addr)   { toast('Informe o endereço!', 'error'); return; }
  if (!S.carrinho.length)                      { toast('Carrinho vazio!', 'error'); return; }

  S.pedidoCount++;
  const sub   = S.carrinho.reduce((s, x) => s + x.preco * x.qty, 0);
  const taxa  = S.deliveryMode === 'entrega' ? S.taxaEntrega : 0;
  const total = sub + taxa;

  const itens = S.carrinho.map(x => ({ ...x }));
  itens.forEach(it => {
    const p = S.produtos.find(x => x.id === it.id);
    if (p) p.estoque = Math.max(0, p.estoque - it.qty);
  });

  const ped = {
    id:          S.pedidoCount,
    cliente:     nome,
    tel,
    obs,
    addr,
    delivery:    S.deliveryMode,
    itens,
    sub,
    taxa,
    total,
    metodo:      S.payMethod,
    status:      'pendente',
    hora:        new Date().toISOString(),
    horaInicio:  Date.now(),
    estimativa:  S.deliveryMode === 'entrega' ? 40 : 20,
    pago:        false,
    data:        new Date().toISOString().slice(0,10),
  };

  S.pedidos.unshift(ped);
  S.lastPedidoId = S.pedidoCount;
  await persist();

  S.carrinho = [];
  updateCartBadge();

  document.getElementById('cart-main-view').style.display    = 'none';
  document.getElementById('cart-success-view').style.display = 'block';
  document.getElementById('suc-num').textContent             = padId(S.pedidoCount);

  renderSuccessTrack(ped);
  toast('✅ Pedido ' + padId(S.pedidoCount) + ' confirmado!', 'success');

  setTimeout(async () => {
    const p2 = S.pedidos.find(x => x.id === S.pedidoCount);
    if (p2 && p2.status === 'pendente') {
      p2.status = 'preparo';
      await persist();
      renderSuccessTrack(p2);
      renderTrack();
    }
  }, 4000);
}

function renderSuccessTrack(ped) {
  const steps = [
    { icon:'ti-check',       lbl:'Recebido'   },
    { icon:'ti-flame',       lbl:'Preparando' },
    { icon:'ti-package',     lbl:'Pronto'     },
    { icon:'ti-check-circle',lbl:'Entregue'   },
  ];
  const order = ['pendente','preparo','pronto','entregue'];
  const cur   = order.indexOf(ped.status);
  ['td1','td2','td3','td4'].forEach((id, i) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = 'tb-dot' + (i <= cur ? ' done' : '');
    el.innerHTML = `<i class="ti ${steps[i].icon}" style="font-size:13px"></i>`;
  });
  const sucInfo = document.getElementById('suc-delivery-info');
  if (ped.estimativa && ped.status !== 'entregue') {
    const elapsed = Math.floor((Date.now() - ped.horaInicio) / 60000);
    const rem     = Math.max(0, ped.estimativa - elapsed);
    sucInfo.textContent =
      (ped.delivery === 'entrega' ? '🛵 Entrega: ' + ped.addr : '🏪 Retirada na loja') +
      (rem > 0 ? `  ·  ⏱ ~${rem} min` : '  ·  Pronto em breve!');
  }
}

function newOrder() {
  document.getElementById('cart-main-view').style.display    = 'block';
  document.getElementById('cart-success-view').style.display = 'none';
  storeTab('cardapio');
}

/* =============================================
   STORE — ACOMPANHAR
   ============================================= */
function renderTrack() {
  const list = document.getElementById('track-list');
  if (!list) return;
  const myName = document.getElementById('f-nome')?.value.trim();
  const shown  = myName
    ? S.pedidos.filter(p => p.cliente === myName)
    : S.pedidos.slice(0, 10);

  if (!shown.length) {
    list.innerHTML = '<div class="empty-box"><i class="ti ti-clipboard-x"></i><p>Nenhum pedido ainda</p></div>';
    return;
  }

  const order = ['pendente','preparo','pronto','entregue'];
  const lbl   = { pendente:'⏳ Aguardando', preparo:'🔥 Preparando', pronto:'✅ Pronto', entregue:'🎉 Entregue', cancelado:'❌ Cancelado' };
  const cls   = { pendente:'sp-pendente', preparo:'sp-preparo', pronto:'sp-pronto', entregue:'sp-entregue', cancelado:'sp-cancelado' };
  const steps = [
    { icon:'ti-check',       lbl:'Recebido'   },
    { icon:'ti-flame',       lbl:'Preparando' },
    { icon:'ti-package',     lbl:'Pronto'     },
    { icon:'ti-check-circle',lbl:'Entregue'   },
  ];

  list.innerHTML = '';
  shown.forEach(p => {
    const d   = document.createElement('div');
    d.className = 'track-card';
    const cur = order.indexOf(p.status);

    let tempoHtml = '';
    if (p.estimativa && p.horaInicio && p.status !== 'entregue' && p.status !== 'cancelado') {
      const rem = Math.max(0, p.estimativa - Math.floor((Date.now() - p.horaInicio) / 60000));
      tempoHtml = `<span style="font-size:11px;color:var(--amber);font-weight:600">⏱ ${rem > 0 ? '~' + rem + ' min' : 'Pronto em breve!'}</span>`;
    }

    const dtag = p.delivery === 'entrega'
      ? `<span class="tc-delivery-badge entrega"><i class="ti ti-truck" style="font-size:10px"></i> Entrega</span>`
      : `<span class="tc-delivery-badge retirada"><i class="ti ti-building-store" style="font-size:10px"></i> Retirada</span>`;

    const stepsHtml = p.status === 'cancelado' ? '' : `
      <div class="track-bar" style="margin:12px 0 4px">
        ${steps.map((s, i) => `
          <div class="tb-step">
            <div class="tb-dot ${i <= cur ? 'done' : ''}"><i class="ti ${s.icon}" style="font-size:11px"></i></div>
            <div class="tb-lbl">${s.lbl}</div>
          </div>`).join('')}
      </div>`;

    d.innerHTML = `
      <div class="tc-head">
        <span class="tc-num">${padId(p.id)} ${dtag}</span>
        <div style="display:flex;align-items:center;gap:8px">${tempoHtml}<span class="status-pill ${cls[p.status]}">${lbl[p.status]}</span></div>
      </div>
      <div class="tc-items">${p.itens.map(x => x.qty + '× ' + x.nome).join(' · ')}${p.obs ? ' · ' + p.obs : ''}</div>
      ${p.addr ? `<div class="tc-items" style="margin-top:2px">📍 ${p.addr}</div>` : ''}
      ${stepsHtml}
      <div class="tc-foot">
        <span class="tc-meta">${fmtTime(p.hora)} · ${p.metodo}</span>
        <span class="tc-total">${fmt(p.total)}</span>
      </div>`;
    list.appendChild(d);
  });
}

/* =============================================
   ADMIN — PANEL SWITCH
   ============================================= */
function adminPanel(p, el) {
  document.querySelectorAll('.admin-panel').forEach(x => x.classList.remove('active'));
  document.querySelectorAll('.admin-nav-item').forEach(x => x.classList.remove('active'));
  document.getElementById('ap-' + p).classList.add('active');
  if (el) el.classList.add('active');

  const titles = {
    dashboard:'Dashboard', pedidos:'Gestão de Pedidos',
    historico:'Histórico de Pedidos', pagamento:'Área de Pagamento',
    produtos:'Produtos', estoque:'Controle de Estoque',
  };
  document.getElementById('admin-page-title').textContent = titles[p] || p;

  if (p === 'dashboard') renderDashboard();
  if (p === 'pedidos')   renderAdminPedidos();
  if (p === 'historico') renderHistorico();
  if (p === 'pagamento') renderPagamento();
  if (p === 'produtos')  renderProdutosTable();
  if (p === 'estoque')   renderEstoque();
}

/* =============================================
   ADMIN — DASHBOARD
   ============================================= */
function renderDashboard() {
  const pagos    = S.pedidos.filter(x => x.pago);
  const fat      = pagos.reduce((s, x) => s + x.total, 0);
  const pend     = S.pedidos.filter(x => x.status === 'pendente').length;
  const estBaixo = S.produtos.filter(x => x.estoque <= x.min).length;

  document.getElementById('m-pedidos').textContent = S.pedidos.length;
  document.getElementById('m-fat').textContent     = fmtK(fat);
  document.getElementById('m-pend').textContent    = pend;
  document.getElementById('m-est').textContent     = estBaixo;
  syncDeliveryAdminCard();

  const badge = document.getElementById('nav-badge-pedidos');
  if (badge) { badge.textContent = pend; badge.style.display = pend > 0 ? 'flex' : 'none'; }

  const dp  = document.getElementById('dash-pedidos');
  const cls = { pendente:'sp-pendente', preparo:'sp-preparo', pronto:'sp-pronto', entregue:'sp-entregue', cancelado:'sp-cancelado' };
  const lbl = { pendente:'Aguardando', preparo:'Preparando', pronto:'Pronto', entregue:'Entregue', cancelado:'Cancelado' };

  if (!dp) return;
  if (!S.pedidos.length) {
    dp.innerHTML = '<div class="empty-box" style="padding:24px"><i class="ti ti-list" style="font-size:32px"></i><p>Sem pedidos ainda</p></div>';
  } else {
    dp.innerHTML = '';
    S.pedidos.slice(0, 6).forEach(p => {
      const d = document.createElement('div');
      d.style.cssText = 'background:white;border:1px solid var(--border);border-radius:var(--r);padding:11px 14px;margin-bottom:8px;display:flex;align-items:center;gap:12px;cursor:pointer;';
      d.onclick = () => { adminPanel('pedidos', document.querySelectorAll('.admin-nav-item')[1]); };
      d.innerHTML = `
        <span style="font-family:'Playfair Display',serif;font-size:16px;font-weight:700;color:var(--blue);min-width:44px">${padId(p.id)}</span>
        <div style="flex:1">
          <div style="font-size:13px;font-weight:700">${p.cliente}</div>
          <div style="font-size:11px;color:var(--muted)">${fmt(p.total)} · ${fmtTime(p.hora)}</div>
        </div>
        <span class="status-pill ${cls[p.status]}">${lbl[p.status]}</span>`;
      dp.appendChild(d);
    });
  }

  const de   = document.getElementById('dash-estoque');
  const lowP = S.produtos.filter(x => x.estoque <= x.min);
  if (!de) return;
  if (!lowP.length) {
    de.innerHTML = '<div class="empty-box" style="padding:24px"><i class="ti ti-check" style="font-size:32px;color:var(--green)"></i><p style="color:var(--green)">Estoque OK!</p></div>';
  } else {
    de.innerHTML = '';
    lowP.forEach(p => {
      const d = document.createElement('div');
      d.style.cssText = 'background:white;border:1px solid var(--border);border-radius:var(--r);padding:11px 14px;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;';
      d.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:24px">${p.emoji}</span>
          <div><div style="font-size:13px;font-weight:700">${p.nome}</div><div style="font-size:11px;color:var(--muted)">Mín: ${p.min} ${p.unit}</div></div>
        </div>
        <span style="font-size:14px;font-weight:700;color:${p.estoque<=0?'var(--red)':'var(--amber)'}">
          ${p.estoque <= 0 ? 'Esgotado' : p.estoque + ' ' + p.unit}
        </span>`;
      de.appendChild(d);
    });
  }
}

function syncDeliveryAdminCard() {
  const toggle = document.getElementById('delivery-toggle-admin');
  const sub    = document.getElementById('dcc-sub');
  const stat   = document.getElementById('dcc-status');
  const icon   = document.getElementById('dcc-icon');
  const card   = document.getElementById('delivery-control-card');
  if (!toggle) return;
  toggle.checked = S.deliveryAtivo;
  if (S.deliveryAtivo) {
    sub.textContent  = 'Disponível para os clientes';
    stat.textContent = 'Ativo';
    stat.style.color = 'var(--green)';
    icon.textContent = '🛵';
    card.classList.remove('dcc-off');
  } else {
    sub.textContent  = 'Clientes veem "Entregador indisponível hoje"';
    stat.textContent = 'Desativado';
    stat.style.color = 'var(--red)';
    icon.textContent = '🚫';
    card.classList.add('dcc-off');
  }
}

/* =============================================
   ADMIN — PEDIDOS ATIVOS
   ============================================= */
function filterPedidos(f, btn) {
  S.pFilter = f;
  document.querySelectorAll('.pf-btn').forEach(x => x.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderAdminPedidos();
}

function renderAdminPedidos() {
  const list     = document.getElementById('admin-pedidos-list');
  // Apenas pedidos não-histórico (ativos = não entregue e não cancelado há mais de 1h)
  const ativos   = S.pedidos.filter(x => x.status !== 'entregue' && x.status !== 'cancelado');
  const filtered = S.pFilter === 'todos' ? S.pedidos.filter(x => x.status !== 'entregue' && x.status !== 'cancelado')
                 : S.pedidos.filter(x => x.status === S.pFilter);

  if (!filtered.length) {
    list.innerHTML = '<div class="empty-box"><i class="ti ti-list"></i><p>Nenhum pedido ativo encontrado</p></div>';
    return;
  }

  const cls      = { pendente:'sp-pendente', preparo:'sp-preparo', pronto:'sp-pronto', entregue:'sp-entregue', cancelado:'sp-cancelado' };
  const lbl      = { pendente:'Aguardando', preparo:'Preparando', pronto:'Pronto', entregue:'Entregue', cancelado:'Cancelado' };
  const prox     = { pendente:'preparo', preparo:'pronto', pronto:'entregue' };
  const stepNames= { pendente:'Aguardando', preparo:'Preparando', pronto:'Pronto', entregue:'Entregue' };
  const stepOrder= ['pendente','preparo','pronto','entregue'];

  list.innerHTML = '';
  filtered.forEach(p => {
    const dtag = p.delivery === 'entrega'
      ? `<span class="delivery-tag entrega"><i class="ti ti-truck" style="font-size:10px"></i> Entrega</span>`
      : `<span class="delivery-tag retirada"><i class="ti ti-building-store" style="font-size:10px"></i> Retirada</span>`;

    const cur = stepOrder.indexOf(p.status);
    const progressHtml = p.status !== 'cancelado' ? `
      <div style="display:flex;gap:4px;margin-top:8px;align-items:center">
        ${stepOrder.map((s, i) => `<div style="flex:1;height:4px;border-radius:2px;background:${i <= cur ? 'var(--blue)' : 'var(--border)'}"></div>`).join('')}
        <span style="font-size:10px;color:var(--muted);margin-left:4px;white-space:nowrap">${stepNames[p.status] || ''}</span>
      </div>` : '';

    let tempoHtml = '';
    if (p.estimativa && p.horaInicio && p.status !== 'entregue' && p.status !== 'cancelado') {
      const rem = Math.max(0, p.estimativa - Math.floor((Date.now() - p.horaInicio) / 60000));
      tempoHtml = `<span style="font-size:10px;color:var(--amber);font-weight:600">⏱ ~${rem} min</span>`;
    }

    const d = document.createElement('div');
    d.className = 'pedido-row-admin';
    d.innerHTML = `
      <div class="pa-num">${padId(p.id)}</div>
      <div class="pa-info">
        <div class="pa-client">${p.cliente}${p.tel ? ' · ' + p.tel : ''}</div>
        <div class="pa-items">${p.itens.map(x => x.qty + '× ' + x.nome).join(', ')}${p.obs ? ' · <em>' + p.obs + '</em>' : ''}</div>
        ${p.addr ? `<div class="pa-items" style="margin-top:2px">📍 ${p.addr}</div>` : ''}
        <div class="pa-meta">${dtag}<span>${fmtTime(p.hora)}</span><span>${p.metodo}</span>
          <span style="color:${p.pago?'var(--green)':'var(--amber)'}">${p.pago ? '✅ Pago' : '⏳ Aguard. pagamento'}</span>
          ${tempoHtml}</div>
        ${progressHtml}
      </div>
      <span class="status-pill ${cls[p.status]}">${lbl[p.status]}</span>
      <div class="pa-total">${fmt(p.total)}</div>
      <div class="pa-actions">
        <button class="btn-sec" onclick="openPedidoModal(${p.id})" style="font-size:11px;padding:6px 10px;"><i class="ti ti-eye"></i> Detalhes</button>
        ${prox[p.status] ? `<button class="btn-sec btn-success" onclick="advStatus(${p.id})" style="font-size:11px;padding:6px 10px;"><i class="ti ti-arrow-right"></i> Avançar</button>` : ''}
        ${p.status !== 'cancelado' && p.status !== 'entregue'
          ? `<button class="btn-sec btn-danger" onclick="cancelPed(${p.id})" style="font-size:11px;padding:6px 10px;"><i class="ti ti-x"></i> Cancelar</button>` : ''}
      </div>`;
    list.appendChild(d);
  });
}

async function advStatus(id) {
  const prox = { pendente:'preparo', preparo:'pronto', pronto:'entregue' };
  const p    = S.pedidos.find(x => x.id === id);
  if (p && prox[p.status]) {
    p.status = prox[p.status];
    await persist();
    renderAdminPedidos();
    renderHistorico();
    renderDashboard();
    renderTrack();
    toast('Pedido ' + padId(id) + ' → ' + p.status, 'success');
    if (S._modalPedidoId === id) openPedidoModal(id);
  }
}

async function cancelPed(id) {
  if (!confirm('Cancelar pedido ' + padId(id) + '?')) return;
  const p = S.pedidos.find(x => x.id === id);
  if (p) {
    p.itens.forEach(it => {
      const prod = S.produtos.find(x => x.id === it.id);
      if (prod) prod.estoque += it.qty;
    });
    p.status = 'cancelado';
    await persist();
    renderAdminPedidos();
    renderHistorico();
    renderDashboard();
    toast('Pedido ' + padId(id) + ' cancelado');
  }
}

/* ─── LIMPAR PEDIDOS ATIVOS ─── */
async function limparPedidos() {
  const ativos = S.pedidos.filter(x => x.status !== 'entregue' && x.status !== 'cancelado').length;
  const msg = ativos > 0
    ? `Existem ${ativos} pedido(s) ainda em aberto. Deseja mesmo limpar TODOS os pedidos ativos (eles irão para o histórico como cancelados)?`
    : 'Deseja limpar todos os pedidos concluídos/cancelados da lista ativa?';
  if (!confirm(msg)) return;

  // Marcar ativos como cancelado e devolver estoque
  S.pedidos.forEach(p => {
    if (p.status !== 'entregue' && p.status !== 'cancelado') {
      p.itens.forEach(it => {
        const prod = S.produtos.find(x => x.id === it.id);
        if (prod) prod.estoque += it.qty;
      });
      p.status = 'cancelado';
    }
  });

  await persist();
  renderAdminPedidos();
  renderHistorico();
  renderDashboard();
  toast('🗑️ Lista de pedidos limpa!', 'success');
}

/* =============================================
   ADMIN — HISTÓRICO DE PEDIDOS
   ============================================= */
function filterHistorico(f, btn) {
  S.hFilter = f;
  document.querySelectorAll('.hf-btn').forEach(x => x.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderHistorico();
}

function searchHistorico(val) {
  S.hSearch = val.toLowerCase();
  renderHistorico();
}

function renderHistorico() {
  const list = document.getElementById('historico-list');
  if (!list) return;

  // Todos os pedidos vão pro histórico (entregues e cancelados em destaque)
  let shown = [...S.pedidos];

  // Filtro por status
  if (S.hFilter !== 'todos') {
    shown = shown.filter(x => x.status === S.hFilter);
  }

  // Filtro por busca (nome, id, itens)
  if (S.hSearch) {
    shown = shown.filter(x =>
      x.cliente.toLowerCase().includes(S.hSearch) ||
      padId(x.id).includes(S.hSearch) ||
      x.itens.some(it => it.nome.toLowerCase().includes(S.hSearch))
    );
  }

  // Totais do filtro atual
  const totalFat = shown.filter(x => x.pago).reduce((s, x) => s + x.total, 0);
  const totalPed = shown.length;
  const totalEntr= shown.filter(x => x.status === 'entregue').length;
  const totalCanc= shown.filter(x => x.status === 'cancelado').length;

  const statsEl = document.getElementById('historico-stats');
  if (statsEl) {
    statsEl.innerHTML = `
      <div class="hist-stat"><div class="hist-stat-val">${totalPed}</div><div class="hist-stat-lbl">Pedidos</div></div>
      <div class="hist-stat"><div class="hist-stat-val" style="color:var(--green)">${fmtK(totalFat)}</div><div class="hist-stat-lbl">Faturado</div></div>
      <div class="hist-stat"><div class="hist-stat-val" style="color:var(--blue)">${totalEntr}</div><div class="hist-stat-lbl">Entregues</div></div>
      <div class="hist-stat"><div class="hist-stat-val" style="color:var(--red)">${totalCanc}</div><div class="hist-stat-lbl">Cancelados</div></div>`;
  }

  if (!shown.length) {
    list.innerHTML = '<div class="empty-box"><i class="ti ti-history"></i><p>Nenhum pedido encontrado</p></div>';
    return;
  }

  const cls = { pendente:'sp-pendente', preparo:'sp-preparo', pronto:'sp-pronto', entregue:'sp-entregue', cancelado:'sp-cancelado' };
  const lbl = { pendente:'Aguardando', preparo:'Preparando', pronto:'Pronto', entregue:'Entregue', cancelado:'Cancelado' };

  list.innerHTML = '';
  shown.forEach(p => {
    const dtag = p.delivery === 'entrega'
      ? `<span class="delivery-tag entrega"><i class="ti ti-truck" style="font-size:10px"></i> Entrega</span>`
      : `<span class="delivery-tag retirada"><i class="ti ti-building-store" style="font-size:10px"></i> Retirada</span>`;

    const d = document.createElement('div');
    d.className = 'pedido-row-admin';
    d.style.cursor = 'pointer';
    d.onclick = () => openPedidoModal(p.id);
    d.innerHTML = `
      <div class="pa-num">${padId(p.id)}<div style="font-size:9px;color:var(--muted);margin-top:2px;font-weight:400">${fmtDate(p.hora)}</div></div>
      <div class="pa-info">
        <div class="pa-client">${p.cliente}${p.tel ? ' · ' + p.tel : ''}</div>
        <div class="pa-items">${p.itens.map(x => x.qty + '× ' + x.nome).join(', ')}${p.obs ? ' · <em>' + p.obs + '</em>' : ''}</div>
        ${p.addr ? `<div class="pa-items" style="margin-top:2px">📍 ${p.addr}</div>` : ''}
        <div class="pa-meta">${dtag}<span>${fmtTime(p.hora)}</span><span>${p.metodo}</span>
          <span style="color:${p.pago?'var(--green)':'var(--amber)'}">${p.pago ? '✅ Pago' : '❌ Não pago'}</span>
        </div>
      </div>
      <span class="status-pill ${cls[p.status]}">${lbl[p.status]}</span>
      <div class="pa-total">${fmt(p.total)}</div>
      <div class="pa-actions">
        <button class="btn-sec" onclick="event.stopPropagation();openPedidoModal(${p.id})" style="font-size:11px;padding:6px 10px;">
          <i class="ti ti-eye"></i> Ver
        </button>
      </div>`;
    list.appendChild(d);
  });
}

/* ─── LIMPAR HISTÓRICO COMPLETO ─── */
async function limparHistorico() {
  if (!confirm('ATENÇÃO: isso apagará TODO o histórico de pedidos permanentemente. Tem certeza?')) return;
  if (!confirm('Confirme novamente: apagar TODOS os pedidos do histórico?')) return;
  S.pedidos = [];
  S.pedidoCount = 0;
  await persist();
  renderHistorico();
  renderAdminPedidos();
  renderDashboard();
  toast('🗑️ Histórico apagado!', 'success');
}

/* ─── EXPORTAR CSV ─── */
function exportarHistorico() {
  if (!S.pedidos.length) { toast('Nenhum pedido para exportar', 'error'); return; }
  const rows = [['ID','Data','Hora','Cliente','Telefone','Itens','Obs','Endereço','Tipo','Subtotal','Taxa','Total','Pagamento','Pago','Status']];
  S.pedidos.forEach(p => {
    rows.push([
      padId(p.id),
      fmtDate(p.hora),
      fmtTime(p.hora),
      p.cliente,
      p.tel || '',
      p.itens.map(x => x.qty + 'x ' + x.nome).join(' | '),
      p.obs || '',
      p.addr || '',
      p.delivery === 'entrega' ? 'Entrega' : 'Retirada',
      p.sub.toFixed(2),
      p.taxa.toFixed(2),
      p.total.toFixed(2),
      p.metodo,
      p.pago ? 'Sim' : 'Não',
      p.status,
    ]);
  });
  const csv  = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `historico_pedidos_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('📥 CSV exportado!', 'success');
}

/* =============================================
   ADMIN — MODAL DETALHES DO PEDIDO
   ============================================= */
function openPedidoModal(id) {
  const p = S.pedidos.find(x => x.id === id);
  if (!p) return;
  S._modalPedidoId = id;

  const order = ['pendente','preparo','pronto','entregue'];
  const cur   = order.indexOf(p.status);
  const steps = [
    { icon:'ti-check',       lbl:'Recebido'   },
    { icon:'ti-flame',       lbl:'Preparando' },
    { icon:'ti-package',     lbl:'Pronto'     },
    { icon:'ti-check-circle',lbl:'Entregue'   },
  ];

  document.getElementById('mp-title').textContent  = `Pedido ${padId(p.id)} — ${p.cliente}`;
  document.getElementById('mp-cliente').textContent = p.cliente;
  document.getElementById('mp-tel').textContent    = p.tel || 'Sem telefone';

  if (p.delivery === 'entrega') {
    document.getElementById('mp-delivery-type').textContent = '🛵 Entrega';
    document.getElementById('mp-addr').textContent          = p.addr || '—';
  } else {
    document.getElementById('mp-delivery-type').textContent = '🏪 Retirada na loja';
    document.getElementById('mp-addr').textContent          = '—';
  }

  const trackBar = document.getElementById('mp-track-bar');
  trackBar.innerHTML = p.status === 'cancelado'
    ? `<div style="text-align:center;color:var(--red);font-weight:700;font-size:13px">❌ Pedido Cancelado</div>`
    : steps.map((s, i) => `
        <div class="tb-step">
          <div class="tb-dot ${i <= cur ? 'done' : ''}"><i class="ti ${s.icon}" style="font-size:11px"></i></div>
          <div class="tb-lbl">${s.lbl}</div>
        </div>`).join('');

  document.getElementById('mp-itens').innerHTML = p.itens.map(it => `
    <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:13px">
      <span>${it.qty}× ${it.nome} <span style="color:var(--muted);font-size:11px">/ ${it.unit}</span></span>
      <span style="font-weight:700">${fmt(it.preco * it.qty)}</span>
    </div>`).join('');

  const obsWrap = document.getElementById('mp-obs-wrap');
  if (p.obs) { obsWrap.style.display = 'block'; document.getElementById('mp-obs').textContent = p.obs; }
  else        { obsWrap.style.display = 'none'; }

  document.getElementById('mp-sub').textContent    = fmt(p.sub);
  document.getElementById('mp-taxa').textContent   = p.taxa > 0 ? fmt(p.taxa) : 'Grátis';
  document.getElementById('mp-total').textContent  = fmt(p.total);
  document.getElementById('mp-metodo').textContent = p.metodo || '—';
  document.getElementById('mp-data-hora').textContent = fmtDateTime(p.hora);

  const badge = document.getElementById('mp-pago-badge');
  badge.textContent       = p.pago ? 'PAGO' : 'PENDENTE';
  badge.style.background  = p.pago ? 'var(--green)' : 'var(--amber)';
  badge.style.color       = 'white';

  const tempoEl = document.getElementById('mp-tempo-est');
  if (p.estimativa && p.horaInicio && p.status !== 'entregue' && p.status !== 'cancelado') {
    const rem = Math.max(0, p.estimativa - Math.floor((Date.now() - p.horaInicio) / 60000));
    tempoEl.textContent = `⏱ Tempo estimado: ~${p.estimativa} min · Restam ~${rem} min`;
  } else {
    tempoEl.textContent = '';
  }

  const prox   = { pendente:'preparo', preparo:'pronto', pronto:'entregue' };
  const actEl  = document.getElementById('mp-actions');
  actEl.innerHTML = '';

  if (prox[p.status]) {
    const btnAdv = document.createElement('button');
    btnAdv.className   = 'btn-primary';
    btnAdv.style.cssText = 'flex:1;justify-content:center;padding:10px';
    btnAdv.innerHTML   = `<i class="ti ti-arrow-right"></i> Avançar para "${
      {preparo:'Preparando',pronto:'Pronto',entregue:'Entregue'}[prox[p.status]]}"`;
    btnAdv.onclick = () => advStatus(p.id);
    actEl.appendChild(btnAdv);
  }

  if (p.status !== 'cancelado' && p.status !== 'entregue') {
    const btnCan = document.createElement('button');
    btnCan.className    = 'btn-sec btn-danger';
    btnCan.style.cssText = 'padding:10px 16px';
    btnCan.innerHTML    = `<i class="ti ti-x"></i> Cancelar`;
    btnCan.onclick = () => { cancelPed(p.id); closePedidoModal(); };
    actEl.appendChild(btnCan);
  }

  document.getElementById('modal-pedido').classList.add('open');
}

function closePedidoModal() {
  document.getElementById('modal-pedido').classList.remove('open');
  S._modalPedidoId = null;
}

/* =============================================
   ADMIN — PAGAMENTO
   ============================================= */
function renderPagamento() {
  const pend  = S.pedidos.filter(x => !x.pago && x.status !== 'cancelado');
  const pagos = S.pedidos.filter(x => x.pago);

  const pl = document.getElementById('pag-lista-pend');
  if (!pend.length) {
    pl.innerHTML = '<div style="padding:16px 0;color:var(--muted);font-size:13px;text-align:center;">Nenhum pedido aguardando</div>';
  } else {
    pl.innerHTML = '';
    pend.forEach(p => {
      const d = document.createElement('div');
      d.className = 'pag-item';
      d.innerHTML = `
        <div><strong>${padId(p.id)}</strong> ${p.cliente}
          <br><span style="font-size:11px;color:var(--muted)">${p.itens.map(x => x.qty+'× '+x.nome).join(', ')}</span>
        </div>
        <span style="font-weight:700">${fmt(p.total)}</span>`;
      pl.appendChild(d);
    });
  }

  const pg = document.getElementById('pag-lista-pagos');
  if (!pagos.length) {
    pg.innerHTML = '<div style="padding:12px 0;color:var(--muted);font-size:13px;">Nenhum pagamento ainda</div>';
  } else {
    pg.innerHTML = '';
    pagos.forEach(p => {
      const d = document.createElement('div');
      d.className = 'pag-item';
      d.innerHTML = `
        <div><strong>${padId(p.id)}</strong> ${p.cliente}</div>
        <div style="text-align:right">
          <div style="font-weight:700;color:var(--green)">${fmt(p.total)}</div>
          <div style="font-size:11px;color:var(--muted)">${p.metodo}</div>
        </div>`;
      pg.appendChild(d);
    });
  }

  document.getElementById('pag-total-dia').textContent = fmt(pagos.reduce((s, x) => s + x.total, 0));

  const sel  = document.getElementById('pag-select');
  const prev = sel.value;
  sel.innerHTML = '<option value="">Selecione...</option>';
  pend.forEach(p => { sel.innerHTML += `<option value="${p.id}">${padId(p.id)} – ${p.cliente} (${fmt(p.total)})</option>`; });
  if (prev) sel.value = prev;

  const metodos = { dinheiro:0, pix:0, debito:0, credito:0 };
  pagos.forEach(x => { if (x.metodo) metodos[x.metodo] = (metodos[x.metodo]||0) + x.total; });
  const icons = { dinheiro:'💵', pix:'📱', debito:'💳', credito:'💎' };
  const nomes = { dinheiro:'Dinheiro', pix:'PIX', debito:'Débito', credito:'Crédito' };
  document.getElementById('pag-resumo').innerHTML = Object.entries(metodos).map(([k,v]) =>
    `<div class="md-box"><div class="md-box-val">${fmt(v)}</div><div class="md-box-lbl">${icons[k]} ${nomes[k]}</div></div>`
  ).join('');
}

function calcTroco() {
  const id  = parseInt(document.getElementById('pag-select').value);
  const p   = S.pedidos.find(x => x.id === id);
  if (!p) return;
  const rec = parseFloat(document.getElementById('pag-recebido').value) || 0;
  document.getElementById('troco-val').textContent = fmt(Math.max(0, rec - p.total));
}

async function registrarPag() {
  const id = parseInt(document.getElementById('pag-select').value);
  if (!id) { toast('Selecione um pedido!', 'error'); return; }
  const p = S.pedidos.find(x => x.id === id);
  if (!p) return;
  p.pago   = true;
  p.metodo = S.admPay;
  if (['pronto','pendente','preparo'].includes(p.status)) p.status = 'entregue';
  await persist();
  renderPagamento();
  renderDashboard();
  renderHistorico();
  toast('💰 Pagamento ' + padId(id) + ' registrado!', 'success');
  document.getElementById('pag-select').value   = '';
  document.getElementById('pag-recebido').value = '';
  const tv = document.getElementById('troco-val');
  if (tv) tv.textContent = 'R$ 0,00';
}

/* =============================================
   ADMIN — PRODUTOS TABLE
   ============================================= */
function renderProdutosTable() {
  const tbody   = document.getElementById('produtos-table-body');
  const search  = (document.getElementById('prod-search')?.value || '').toLowerCase().trim();
  const sortVal = document.getElementById('prod-sort')?.value || 'nome';
  tbody.innerHTML = '';

  // Rebuild category pills
  const pillsEl = document.getElementById('prod-cat-pills');
  if (pillsEl) {
    const cats = ['Todos', ...new Set(S.produtos.map(p => p.cat))];
    pillsEl.innerHTML = '';
    cats.forEach(c => {
      const b = document.createElement('button');
      b.className = 'prod-cat-pill' + (c === (S.prodCatFilter || 'Todos') ? ' active' : '');
      b.textContent = c;
      b.onclick = () => { S.prodCatFilter = c; renderProdutosTable(); };
      pillsEl.appendChild(b);
    });
  }

  // Filter
  let list = S.produtos.filter(p => {
    const matchCat    = !S.prodCatFilter || S.prodCatFilter === 'Todos' || p.cat === S.prodCatFilter;
    const matchSearch = !search || p.nome.toLowerCase().includes(search) || (p.desc||'').toLowerCase().includes(search);
    return matchCat && matchSearch;
  });

  // Sort
  list = [...list].sort((a, b) => {
    if (sortVal === 'nome')           return a.nome.localeCompare(b.nome);
    if (sortVal === 'nome-desc')      return b.nome.localeCompare(a.nome);
    if (sortVal === 'preco')          return a.preco - b.preco;
    if (sortVal === 'preco-desc')     return b.preco - a.preco;
    if (sortVal === 'estoque')        return a.estoque - b.estoque;
    if (sortVal === 'estoque-desc')   return b.estoque - a.estoque;
    return 0;
  });

  // Count label
  const countEl = document.getElementById('prod-count-label');
  if (countEl) countEl.textContent = list.length + ' produto' + (list.length !== 1 ? 's' : '') + ' encontrado' + (list.length !== 1 ? 's' : '');

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:32px;color:var(--muted);font-size:13px">
      <i class="ti ti-fish" style="font-size:24px;display:block;margin-bottom:8px;opacity:.4"></i>
      Nenhum produto encontrado</td></tr>`;
    return;
  }

  list.forEach(p => {
    const stCls  = p.estoque <= 0 ? 'stock-out' : p.estoque <= p.min ? 'stock-low' : 'stock-ok';
    const inativo = p.ativo === false;
    const tr     = document.createElement('tr');
    if (inativo) tr.style.opacity = '0.5';
    tr.innerHTML = `
      <td><div class="td-img">${p.img ? `<img src="${p.img}" alt="${p.nome}"/>` : '<span>' + p.emoji + '</span>'}</div></td>
      <td>
        <div class="td-name">${p.nome}${inativo ? ' <span class="badge-inativo">Oculto</span>' : ''}</div>
        <div style="font-size:11px;color:var(--muted)">${p.desc}</div>
      </td>
      <td><span class="cat-badge">${p.cat}</span></td>
      <td style="font-weight:700">${fmt(p.preco)}</td>
      <td>${p.unit}</td>
      <td><span class="stock-num ${stCls}">${p.estoque <= 0 ? 'Esgotado' : p.estoque + ' ' + p.unit}</span></td>
      <td>
        <label class="toggle-switch" title="${inativo ? 'Produto oculto — clique para exibir' : 'Produto visível — clique para ocultar'}">
          <input type="checkbox" ${inativo ? '' : 'checked'} onchange="toggleAtivo(${p.id}, this.checked)"/>
          <span class="toggle-slider"></span>
        </label>
      </td>
      <td><div class="td-actions">
        <button class="act-btn" onclick="openModal(${p.id})" title="Editar"><i class="ti ti-edit"></i></button>
        <button class="act-btn del" onclick="delProd(${p.id})" title="Remover"><i class="ti ti-trash"></i></button>
      </div></td>`;
    tbody.appendChild(tr);
  });
}

async function toggleAtivo(id, ativo) {
  const p = S.produtos.find(x => x.id === id);
  if (!p) return;
  p.ativo = ativo;
  await persist();
  renderProdutosTable();
  renderProdutos();
  toast(ativo ? '👁️ ' + p.nome + ' visível no cardápio' : '🙈 ' + p.nome + ' ocultado do cardápio');
}

/* =============================================
   ADMIN — ESTOQUE
   ============================================= */
function renderEstoque() {
  const g = document.getElementById('estoque-grid');
  g.innerHTML = '';
  S.produtos.forEach(p => {
    const max    = p.min * 5 || 10;
    const pct    = Math.min(100, Math.round((p.estoque / max) * 100));
    const barCls = p.estoque <= 0 ? 'out' : p.estoque <= p.min ? 'low' : 'ok';
    const qColor = p.estoque <= 0 ? 'var(--red)' : p.estoque <= p.min ? 'var(--amber)' : 'var(--green)';
    const d      = document.createElement('div');
    d.className  = 'est-card';
    const imgC   = p.img ? `<img src="${p.img}" alt="${p.nome}"/>` : `<span style="font-size:40px">${p.emoji}</span>`;
    d.innerHTML  = `
      <div class="est-card-img">
        ${imgC}
        <label class="upload-overlay" title="Trocar foto">
          <i class="ti ti-camera"></i> Trocar foto
          <input type="file" accept="image/*" onchange="uploadFoto(${p.id},this)" style="display:none"/>
        </label>
      </div>
      <div class="est-card-body">
        <div class="est-card-name">${p.nome}</div>
        <div class="est-card-price">${fmt(p.preco)} / ${p.unit}</div>
        <div class="est-bar-wrap"><div class="est-bar ${barCls}" style="width:${pct}%"></div></div>
        <div class="est-qty-row">
          <span class="est-qty" style="color:${qColor}">${p.estoque <= 0 ? 'Esgotado' : p.estoque + ' ' + p.unit}</span>
          <span class="est-min">Mín: ${p.min}</span>
        </div>
        <div class="est-ctrl">
          <button class="est-btn" onclick="adjEst(${p.id},-1)">−</button>
          <span class="est-ctrl-val">${p.estoque}</span>
          <span class="est-ctrl-unit">${p.unit}</span>
          <button class="est-btn" onclick="adjEst(${p.id},1)">+</button>
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn-sec" style="flex:1;font-size:11px;padding:6px 8px;" onclick="openModal(${p.id})"><i class="ti ti-edit"></i> Editar</button>
          <button class="btn-sec btn-danger" style="flex:1;font-size:11px;padding:6px 8px;" onclick="delProd(${p.id})"><i class="ti ti-trash"></i> Remover</button>
        </div>
      </div>`;
    g.appendChild(d);
  });
}

function adjEst(id, dir) {
  const p = S.produtos.find(x => x.id === id);
  if (!p) return;
  const q = parseFloat(prompt((dir > 0 ? 'Qtd de ENTRADA' : 'Qtd de SAÍDA') + ' para ' + p.nome + ' (' + p.unit + '):')) || 0;
  if (q <= 0) return;
  p.estoque = Math.max(0, p.estoque + dir * q);
  persist();
  renderEstoque();
  renderProdutosTable();
  renderDashboard();
  toast((dir > 0 ? '📦 Entrada' : '📤 Saída') + ' de ' + q + ' ' + p.unit + ' · ' + p.nome);
}

async function uploadFoto(id, input) {
  const f = input.files[0];
  if (!f) return;
  // Redimensionar imagem antes de salvar (mantém qualidade, reduz tamanho)
  const canvas = document.createElement('canvas');
  const img    = new Image();
  img.onload = async () => {
    const MAX  = 600;
    let w = img.width, h = img.height;
    if (w > MAX || h > MAX) {
      if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
      else        { w = Math.round(w * MAX / h); h = MAX; }
    }
    canvas.width  = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const p = S.produtos.find(x => x.id === id);
    if (p) {
      p.img = dataUrl;
      await persist();
      renderEstoque();
      renderProdutosTable();
      renderProdutos();
      toast('📷 Foto atualizada!', 'success');
    }
  };
  img.src = URL.createObjectURL(f);
}

/* =============================================
   MODAL — ADD / EDIT PRODUCT
   ============================================= */
function openModal(editId = null) {
  S.editId = editId;
  S.newImg = null;
  const m  = document.getElementById('modal-add');
  if (editId) {
    const p = S.produtos.find(x => x.id === editId);
    document.getElementById('modal-title-text').textContent = 'Editar produto';
    document.getElementById('m-nome').value    = p.nome;
    document.getElementById('m-cat').value     = p.cat;
    document.getElementById('m-preco').value   = p.preco;
    document.getElementById('m-unit').value    = p.unit;
    document.getElementById('m-estoque').value = p.estoque;
    document.getElementById('m-min').value     = p.min;
    document.getElementById('m-desc').value    = p.desc;
    document.getElementById('m-ativo').checked = p.ativo !== false;
    S.newImg = p.img || null;
    setImgDropPreview(S.newImg);
  } else {
    document.getElementById('modal-title-text').textContent = 'Adicionar produto';
    ['m-nome','m-preco','m-estoque','m-min','m-desc'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('m-cat').value  = 'Peixes';
    document.getElementById('m-unit').value = 'kg';
    setImgDropPreview(null);
  }
  m.classList.add('open');
}

function closeModal() { document.getElementById('modal-add').classList.remove('open'); }

function setImgDropPreview(src) {
  const drop = document.getElementById('img-drop');
  if (src) {
    drop.innerHTML = `<img src="${src}" alt="preview"/><span class="img-drop-label">Clique para trocar</span><input type="file" id="img-file" accept="image/*" onchange="previewImg(this)" style="display:none"/>`;
  } else {
    drop.innerHTML = `<i class="ti ti-camera" style="font-size:22px"></i>Clique para adicionar foto<input type="file" id="img-file" accept="image/*" onchange="previewImg(this)" style="display:none"/>`;
  }
}

function previewImg(input) {
  const f = input.files[0];
  if (!f) return;
  const canvas = document.createElement('canvas');
  const img    = new Image();
  img.onload = () => {
    const MAX = 600;
    let w = img.width, h = img.height;
    if (w > MAX || h > MAX) {
      if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
      else        { w = Math.round(w * MAX / h); h = MAX; }
    }
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    S.newImg = canvas.toDataURL('image/jpeg', 0.82);
    setImgDropPreview(S.newImg);
  };
  img.src = URL.createObjectURL(f);
}

async function saveProduto() {
  const nome  = document.getElementById('m-nome').value.trim();
  const preco = parseFloat(document.getElementById('m-preco').value) || 0;
  const cat   = document.getElementById('m-cat').value;
  const unit  = document.getElementById('m-unit').value;
  const est   = parseFloat(document.getElementById('m-estoque').value) || 0;
  const min   = parseFloat(document.getElementById('m-min').value) || 1;
  const desc  = document.getElementById('m-desc').value.trim() || 'Produto fresco';
  const ativo = document.getElementById('m-ativo').checked;

  if (!nome)     { toast('Informe o nome do produto!', 'error'); return; }
  if (preco <= 0){ toast('Informe um preço válido!', 'error');   return; }

  if (S.editId) {
    const p = S.produtos.find(x => x.id === S.editId);
    Object.assign(p, { nome, cat, preco, unit, estoque: est, min, desc, img: S.newImg, ativo });
    toast('✅ Produto atualizado!', 'success');
  } else {
    const emojis = { 'Peixes':'🐟', 'Frutos do Mar':'🦐', 'Outros':'🛒' };
    S.produtos.push({ id: S.nextId++, emoji: emojis[cat]||'🐟', nome, cat, preco, unit, estoque: est, min, desc, img: S.newImg, ativo });
    toast('✅ ' + nome + ' adicionado!', 'success');
  }

  await persist();
  closeModal();
  renderProdutosTable();
  renderEstoque();
  renderDashboard();
  renderProdutos();
}

async function delProd(id) {
  if (!confirm('Remover produto do cardápio?')) return;
  S.produtos = S.produtos.filter(x => x.id !== id);
  await persist();
  renderProdutosTable();
  renderEstoque();
  renderProdutos();
  toast('🗑️ Produto removido');
}

/* =============================================
   INIT — carrega dados do IndexedDB
   ============================================= */
document.addEventListener('DOMContentLoaded', async () => {
  // Mostrar loading enquanto carrega
  document.body.style.opacity = '0';

  try {
    await migrateFromLocalStorage();

    // Carregar produtos
    const prods = await IDB.getAll('produtos');
    if (prods && prods.length) {
      S.produtos = prods;
    } else {
      S.produtos = DEFAULT_PRODUTOS.map(p => ({ ...p }));
      await IDB.putAll('produtos', S.produtos);
    }

    // Carregar pedidos
    const peds = await IDB.getAll('pedidos');
    S.pedidos  = (peds || []).sort((a, b) => b.id - a.id);

    // Carregar contador
    const count = await IDB.getMeta('pedidoCount');
    S.pedidoCount = count || 0;
    S.nextId = S.produtos.length ? Math.max(...S.produtos.map(p => p.id)) + 1 : 1;

    // Carregar estado do delivery
    const da = await IDB.getMeta('deliveryAtivo');
    S.deliveryAtivo = da !== false; // padrão: ativo

  } catch (err) {
    console.error('Erro ao carregar IndexedDB:', err);
    // Fallback: defaults
    S.produtos = DEFAULT_PRODUTOS.map(p => ({ ...p }));
  }

  // Event listeners
  document.getElementById('img-drop')?.addEventListener('click', () => document.getElementById('img-file')?.click());
  document.getElementById('adm-pass')?.addEventListener('keydown', e => { if (e.key === 'Enter') loginAdmin(); });
  document.getElementById('modal-add')?.addEventListener('click', e => { if (e.target === document.getElementById('modal-add')) closeModal(); });
  document.getElementById('modal-pedido')?.addEventListener('click', e => { if (e.target === document.getElementById('modal-pedido')) closePedidoModal(); });
  document.getElementById('admin-login-overlay')?.addEventListener('click', e => { if (e.target === document.getElementById('admin-login-overlay')) closeAdminLogin(); });

  document.body.style.transition = 'opacity .3s';
  document.body.style.opacity = '1';
  enterStore();
});