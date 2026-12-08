const $ = id => document.getElementById(id);
const CATEGORIE = {
  'Abbigliamento uomo': ['Giacche', 'Scarpe', 'Maglie', 'Pantaloni', 'Borse', 'Cappelli'],
  'Abbigliamento donna': ['Giacche', 'Scarpe', 'Maglie', 'Pantaloni', 'Borse', 'Cappelli', 'Vestiti', 'Gonne'],
  Giochi: ['Giochi da tavolo', 'Videogiochi'],
  Altro: []
};
let filtroCat = '', filtroSotto = '';

// porta gli articoli salvati con le vecchie categorie nella nuova struttura
function sistema(a) {
  // la vecchia sezione "Abbigliamento" diventa quella da uomo
  if (a.categoria === 'Abbigliamento') a = { ...a, categoria: 'Abbigliamento uomo' };
  if (CATEGORIE[a.categoria] && (!CATEGORIE[a.categoria].length || CATEGORIE[a.categoria].includes(a.sotto))) return a;
  const nome = String(a.categoria).trim().toLowerCase();
  for (const [categoria, lista] of Object.entries(CATEGORIE)) {
    const sotto = lista.find(s => s.toLowerCase() === nome);
    if (sotto) return { ...a, categoria, sotto };
  }
  return { ...a, categoria: 'Altro', sotto: '' };
}
let db, articoli = [], corrente = null, foto = [], lavoro = Promise.resolve();

const apri = () => new Promise((ok, ko) => {
  const r = indexedDB.open('armadio', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('articoli', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});

// esegue un'operazione e aspetta che sia scritta davvero
const esegui = (modo, fn) => new Promise((ok, ko) => {
  const t = db.transaction('articoli', modo);
  const r = fn(t.objectStore('articoli'));
  t.oncomplete = () => ok(r && r.result);
  t.onerror = t.onabort = () => ko(t.error);
});

// rimpicciolisce la foto a massimo 1280 px
async function riduci(file) {
  const img = await createImageBitmap(file);
  const s = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const euro = n => n.toFixed(2).replace('.', ',') + ' €';

async function carica() {
  articoli = (await esegui('readonly', s => s.getAll())).map(sistema).sort((a, b) => b.creato - a.creato);
  disegna();
}

function pulsanti(nav, voci, attiva, scegli) {
  $(nav).replaceChildren(...['', ...voci].map(v => {
    const b = el('button', { textContent: v || 'Tutti', onclick: () => { scegli(v); disegna(); } });
    b.setAttribute('aria-pressed', v === attiva);
    return b;
  }));
}

// mostra le sottocategorie solo quando la categoria ne ha
function sottocategorie(scelta = '') {
  const lista = CATEGORIE[$('categoria').value] || [];
  $('sotto').replaceChildren(new Option('Scegli…', ''), ...lista.map(s => new Option(s, s)));
  $('sotto').value = scelta;
  $('sotto').required = lista.length > 0;
  $('rigaSotto').hidden = !lista.length;
}

function disegna() {
  pulsanti('filtri', Object.keys(CATEGORIE), filtroCat, v => { filtroCat = v; filtroSotto = ''; });
  const figlie = CATEGORIE[filtroCat] || [];
  if (figlie.length) pulsanti('sottofiltri', figlie, filtroSotto, v => { filtroSotto = v; });
  else $('sottofiltri').replaceChildren();
  const st = $('stato').value;
  const scelti = articoli.filter(a =>
    (!filtroCat || a.categoria === filtroCat) && (!filtroSotto || a.sotto === filtroSotto));
  const lista = scelti.filter(a => st === 'tutti' || (st === 'venduti') === a.venduto);
  $('griglia').replaceChildren(...lista.map(a => {
    const b = el('button', { className: 'carta', onclick: () => apriScheda(a) });
    const testo = el('div');
    testo.append(el('b', { textContent: a.nome }), el('br'),
      (a.sotto || a.categoria) + (a.venduto ? ' · VENDUTO' : ''));
    b.append(el('img', { src: a.foto[0] || '', alt: a.nome }), testo);
    return b;
  }));
  const v = scelti.filter(a => a.venduto);
  // incassi dei venduti meno la spesa per tutti gli articoli (calcolo in centesimi)
  const cent = n => Math.round((n || 0) * 100);
  const g = scelti.reduce((t, a) => t + (a.venduto ? cent(a.vendita) : 0) - cent(a.pagato), 0) / 100;
  const saldo = el('b', { textContent: (g > 0 ? '+' : '') + euro(g) });
  saldo.style.cssText = 'background:#fff;border-radius:6px;padding:2px 8px;color:' +
    (g < 0 ? '#dc2626' : g > 0 ? '#15803d' : '#18181b');
  $('totali').replaceChildren(
    `${scelti.length - v.length} disponibili · ${v.length} venduti · guadagno `, saldo);
}

async function ruota(src) {
  const img = await createImageBitmap(await (await fetch(src)).blob());
  const c = document.createElement('canvas');
  c.width = img.height;
  c.height = img.width;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2);
  x.rotate(Math.PI / 2);
  x.drawImage(img, -img.width / 2, -img.height / 2);
  return c.toDataURL('image/jpeg', 0.75);
}

function trascina(e, box, da) {
  e.preventDefault();
  const maniglia = e.currentTarget;
  maniglia.setPointerCapture(e.pointerId);
  box.classList.add('trascinata');
  let a = da;
  const muovi = ev => {
    const sotto = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.anteprima');
    document.querySelectorAll('.bersaglio').forEach(b => b.classList.remove('bersaglio'));
    if (sotto && $('anteprime').contains(sotto)) {
      a = Number(sotto.dataset.i);
      if (a !== da) sotto.classList.add('bersaglio');
    }
  };
  const fine = ev => {
    maniglia.removeEventListener('pointermove', muovi);
    maniglia.removeEventListener('pointerup', fine);
    maniglia.removeEventListener('pointercancel', fine);
    if (ev.type === 'pointerup' && a !== da) foto.splice(a, 0, foto.splice(da, 1)[0]);
    anteprime();
  };
  maniglia.addEventListener('pointermove', muovi);
  maniglia.addEventListener('pointerup', fine);
  maniglia.addEventListener('pointercancel', fine);
}

function anteprime() {
  $('anteprime').replaceChildren(...foto.map((src, i) => {
    const box = el('div', { className: 'anteprima' });
    box.dataset.i = i;
    const pulsante = (testo, classe, etichetta) => {
      const b = el('button', { type: 'button', textContent: testo, className: classe });
      b.setAttribute('aria-label', etichetta + ' ' + (i + 1));
      return b;
    };
    const elimina = pulsante('✕', 'elimina-foto', 'Elimina foto');
    elimina.onclick = () => {
      if (!confirm('Eliminare questa foto?')) return;
      foto.splice(i, 1);
      anteprime();
    };
    const gira = pulsante('⟳', 'ruota-foto', 'Ruota foto');
    gira.onclick = async () => {
      try {
        const nuova = await ruota(src);
        if (foto[i] !== src) return;
        foto[i] = nuova;
        anteprime();
      } catch { alert('Rotazione non riuscita'); }
    };
    const sposta = pulsante('☰', 'sposta-foto', 'Sposta foto');
    sposta.onpointerdown = e => trascina(e, box, i);
    box.append(el('img', { src }), elimina, gira, sposta);
    return box;
  }));
}

function apriScheda(a) {
  corrente = a;
  $('form').reset();
  foto = a ? [...a.foto] : [];
  for (const k of ['nome', 'pagato', 'vendita']) $(k).value = a?.[k] ?? '';
  $('categoria').value = a?.categoria ?? filtroCat;
  sottocategorie(a?.sotto ?? filtroSotto);
  $('venduto').textContent = a?.venduto ? 'Rimetti disponibile' : 'Segna venduto';
  $('elimina').hidden = !a;
  anteprime();
  $('scheda').showModal();
}

async function salva(venduto) {
  if (!$('form').reportValidity()) return;
  await lavoro;
  if (!foto.length) return alert('Aggiungi almeno una foto');
  const num = id => $(id).value === '' ? null : Number($(id).value);
  try {
    await esegui('readwrite', s => s.put({
      id: corrente?.id ?? crypto.randomUUID(),
      creato: corrente?.creato ?? Date.now(),
      nome: $('nome').value.trim(),
      categoria: $('categoria').value,
      sotto: $('sotto').value,
      pagato: num('pagato'),
      vendita: num('vendita'),
      venduto, foto
    }));
  } catch (e) { return alert('Salvataggio non riuscito: ' + e); }
  $('scheda').close();
  await carica();
}

$('foto').onchange = $('scatta').onchange = e => {
  const input = e.target, files = [...input.files], destinazione = foto;
  lavoro = lavoro.then(async () => {
    for (const f of files) destinazione.push(await riduci(f));
    input.value = '';
    anteprime();
  }).catch(() => alert('Foto non leggibile, prova in formato JPG'));
};
const comeFile = () => Promise.all(foto.map(async (src, i) =>
  new File([await (await fetch(src)).blob()], `articolo-${Date.now()}-${i + 1}.jpg`, { type: 'image/jpeg' })));

$('condividi').onclick = async () => {
  await lavoro;
  const files = await comeFile();
  if (!files.length) return alert('Nessuna foto');
  if (!navigator.canShare?.({ files })) return alert('Condivisione non disponibile: usa "Scarica foto"');
  try { await navigator.share({ files }); }
  catch (e) { if (e.name !== 'AbortError') alert('Condivisione non riuscita: usa "Scarica foto"'); }
};
$('scarica').onclick = async () => {
  await lavoro;
  for (const f of await comeFile()) {
    const url = URL.createObjectURL(f);
    el('a', { href: url, download: f.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    await new Promise(ok => setTimeout(ok, 300));
  }
};
$('form').onsubmit = e => { e.preventDefault(); salva(corrente?.venduto ?? false); };
$('venduto').onclick = () => salva(!corrente?.venduto);
$('elimina').onclick = async () => {
  if (!confirm('Eliminare questo articolo e le sue foto?')) return;
  await esegui('readwrite', s => s.delete(corrente.id));
  $('scheda').close();
  carica();
};
$('chiudi').onclick = () => $('scheda').close();
$('nuovo').onclick = () => apriScheda(null);
$('stato').onchange = disegna;
$('categoria').replaceChildren(new Option('Scegli…', ''), ...Object.keys(CATEGORIE).map(c => new Option(c, c)));
$('categoria').onchange = () => sottocategorie();

$('esporta').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(articoli)], { type: 'application/json' }));
  el('a', { href: url, download: `armadio-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
$('importa').onclick = () => $('fileBackup').click();
$('fileBackup').onchange = async () => {
  try {
    const dati = JSON.parse(await $('fileBackup').files[0].text());
    await esegui('readwrite', s => { dati.forEach(a => s.put(a)); });
    await carica();
    alert('Backup ripristinato');
  } catch { alert('File di backup non valido'); }
  $('fileBackup').value = '';
};

apri().then(d => { db = d; return carica(); });
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
