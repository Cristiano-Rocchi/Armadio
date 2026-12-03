const $ = id => document.getElementById(id);
const BASE = ['Scarpe', 'Giacche', 'Maglie', 'Pantaloni', 'Borse', 'Altro'];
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
  articoli = (await esegui('readonly', s => s.getAll())).sort((a, b) => b.creato - a.creato);
  const cat = [...new Set([...BASE, ...articoli.map(a => a.categoria)])];
  const scelta = $('filtro').value;
  $('filtro').replaceChildren(new Option('Tutte le categorie', ''), ...cat.map(c => new Option(c, c)));
  $('filtro').value = cat.includes(scelta) ? scelta : '';
  $('categorie').replaceChildren(...cat.map(c => new Option(c, c)));
  disegna();
}

function disegna() {
  const st = $('stato').value, c = $('filtro').value;
  const lista = articoli.filter(a =>
    (st === 'tutti' || (st === 'venduti') === a.venduto) && (!c || a.categoria === c));
  $('griglia').replaceChildren(...lista.map(a => {
    const b = el('button', { className: 'carta', onclick: () => apriScheda(a) });
    const testo = el('div');
    testo.append(el('b', { textContent: a.nome }), el('br'),
      a.categoria + (a.venduto ? ' · VENDUTO' : ''));
    b.append(el('img', { src: a.foto[0] || '', alt: a.nome }), testo);
    return b;
  }));
  const v = articoli.filter(a => a.venduto);
  // incassi dei venduti meno la spesa per tutti gli articoli (calcolo in centesimi)
  const cent = n => Math.round((n || 0) * 100);
  const g = articoli.reduce((t, a) => t + (a.venduto ? cent(a.vendita) : 0) - cent(a.pagato), 0) / 100;
  const saldo = el('b', { textContent: (g > 0 ? '+' : '') + euro(g) });
  saldo.style.cssText = 'background:#fff;border-radius:6px;padding:2px 8px;color:' +
    (g < 0 ? '#dc2626' : g > 0 ? '#15803d' : '#18181b');
  $('totali').replaceChildren(
    `${articoli.length - v.length} disponibili · ${v.length} venduti · guadagno `, saldo);
}

function anteprime() {
  $('anteprime').replaceChildren(...foto.map(src => el('img', { src })));
}

function apriScheda(a) {
  corrente = a;
  $('form').reset();
  foto = a ? [...a.foto] : [];
  for (const k of ['nome', 'categoria', 'pagato', 'vendita']) $(k).value = a?.[k] ?? '';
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
      categoria: $('categoria').value.trim(),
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
$('stato').onchange = $('filtro').onchange = disegna;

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
