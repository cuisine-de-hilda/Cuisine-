'use strict';
const app = document.getElementById('app');
const CATS = ['Entrée', 'Plat', 'Dessert', 'Apéritif', 'Sauce', 'Autre'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let db, filtre = { q: '', cat: '' }, partage = '';

function ouvrir() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('cuisine-hilda', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('recettes', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
function tx(mode, fn) {
  return new Promise((ok, ko) => {
    const t = db.transaction('recettes', mode);
    const req = fn(t.objectStore('recettes'));
    t.oncomplete = () => ok(req && req.result);
    t.onerror = t.onabort = () => ko(t.error);
  });
}
const toutes = () => tx('readonly', s => s.getAll());
const une = id => tx('readonly', s => s.get(id));
const sauver = r => tx('readwrite', s => s.put(r));
const effacer = id => tx('readwrite', s => s.delete(id));
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function lireFiche(texte) {
  const cles = { 'TITRE':'titre', 'CATEGORIE':'categorie', 'PERSONNES':'personnes', 'PREPARATION':'preparation', 'CUISSON':'cuisson', 'MATERIEL':'materiel', 'INGREDIENTS':'ingredients', 'ETAPES':'etapes', 'ASTUCE DU CHEF':'astuce' };
  const sansAccent = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  // Remet à la ligne les rubriques en majuscules collées les unes à la suite des autres
  const rubriques = /[ \t]*(?<![\p{L}])((?:TITRE|CAT[ÉE]GORIE|PERSONNES|PR[ÉE]PARATION|CUISSON|MAT[ÉE]RIEL|INGR[ÉE]DIENTS|[ÉE]TAPES|ASTUCE DU CHEF)(?:[ \t]*\([^)\n]*\))?[ \t\u00a0\u202f]*[:：])/gu;
  const lignes = String(texte).normalize('NFC').replace(rubriques, '\n$1').split(/\r\n|\r|\n|\u2028|\u2029/);
  const fiche = {};
  let cle = null;
  for (const brute of lignes) {
    const ligne = brute.replace(/\*\*|__|`/g, '').replace(/^[\s>#]+/, '').trim();
    if (!ligne || /^[-*_]{3,}$/.test(ligne)) continue;
    // « TITRE : x », « Ingrédients (pour 6) : » ou « ÉTAPES » seul sur sa ligne
    const m = ligne.match(/^[^\p{L}\p{N}]*([\p{L} ]+?)\s*(\([^)]*\))?\s*(?:[:：]\s*(.*))?$/u);
    const nom = m && cles[sansAccent(m[1]).replace(/\s+/g, ' ').trim()];
    // Une rubrique en minuscules déjà remplie est une phrase de la recette, pas un nouveau titre
    if (nom && (m[1] === m[1].toUpperCase() || !(nom in fiche))) {
      cle = nom;
      fiche[cle] = (m[3] || '').trim();
    } else if (cle) fiche[cle] += (fiche[cle] ? '\n' : '') + ligne;
  }
  if (fiche.categorie) fiche.categorie = CATS.find(c => sansAccent(fiche.categorie).startsWith(sansAccent(c))) || 'Autre';
  return fiche;
}

function reduire(fichier) {
  return new Promise((ok, ko) => {
    const img = new Image(), url = URL.createObjectURL(fichier);
    img.onload = () => {
      const k = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', .8));
    };
    img.onerror = () => ko(new Error('photo'));
    img.src = url;
  });
}

async function accueil() {
  const liste = await toutes();
  const dernier = Number(localStorage.getItem('sauvegarde') || 0);
  const rappel = liste.length && Date.now() - dernier > 14 * 864e5;
  app.innerHTML = `<h1>La cuisine de Hilda</h1>
  <p class="sous">Qu'est-ce qui te ferait plaisir aujourd'hui ?</p>
  <img class="hero" src="hero.svg" alt="Cocotte de légumes mijotés">
  ${rappel ? '<p class="note"><a href="#/sauvegarde">Pense à mettre tes recettes à l\'abri.</a></p>' : ''}
  <a class="btn plein grand" href="https://claude.ai/projects">Parler à mon Chef</a>
  <div class="grille">
    <a class="btn" href="#/cuisine">Je cuisine</a><a class="btn" href="#/frigo">Mon frigo</a>
    <a class="btn" href="#/recettes">Mes recettes</a><a class="btn" href="#/menus">Mes menus</a>
    <a class="btn" href="#/inspirations">Mes inspirations</a><a class="btn" href="#/sante">Santé et plaisir</a>
  </div>
  <div class="defi"><h2>Le défi du Chef</h2><p>${esc(defi())}</p><button id="defi">Relever le défi</button></div>`;
  document.getElementById('defi').onclick = () => demander('Chef, je relève le défi : ' + defi() + ' Guide-moi.');
}

async function recettes() {
  const liste = (await toutes()).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  app.innerHTML = `<a class="btn" href="#/">← Accueil</a><h2>Mes recettes</h2>
  <div class="grille"><a class="btn plein" href="#/nouvelle">Nouvelle recette</a><a class="btn" href="#/coller">Coller une fiche</a></div>
  <label for="q">Chercher</label><input id="q" value="${esc(filtre.q)}" placeholder="Titre ou ingrédient">
  <label for="cat">Catégorie</label><select id="cat"><option value="">Toutes</option><option value="fav">Favorites</option><option value="tester">À tester</option>${CATS.map(c => `<option>${c}</option>`).join('')}</select>
  <div id="liste"></div><a class="btn" href="#/sauvegarde">Mettre mes recettes à l'abri</a>`;
  const q = document.getElementById('q'), cat = document.getElementById('cat');
  const net = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const montrer = () => {
    filtre = { q: q.value, cat: cat.value };
    const v = liste.filter(r => net(r.titre + ' ' + r.ingredients).includes(net(q.value)) &&
      (!cat.value || (cat.value === 'fav' ? r.favori : cat.value === 'tester' ? r.aTester : r.categorie === cat.value)));
    document.getElementById('liste').innerHTML = v.map(r => `<a class="btn carte" href="#/voir/${esc(r.id)}">${r.photo ? `<img src="${esc(r.photo)}" alt="">` : ''}<span>${r.favori ? '★ ' : ''}${esc(r.titre)}</span></a>`).join('') ||
      `<p class="note">${liste.length ? 'Aucune recette trouvée.' : 'Ton carnet attend sa première recette.'}</p>`;
  };
  cat.value = filtre.cat; q.oninput = montrer; cat.onchange = montrer; montrer();
}

async function voir(id) {
  const r = await une(id);
  if (!r) return aller('#/recettes');
  const bloc = (t, v) => v ? `<h3>${t}</h3><p class="texte">${esc(v)}</p>` : '';
  app.innerHTML = `<a class="btn" href="#/recettes">← Mes recettes</a><h2>${esc(r.titre)}</h2>
  ${r.photo ? `<img class="photo" src="${esc(r.photo)}" alt="Photo du plat">` : ''}
  <p>${[r.categorie, r.personnes && r.personnes + ' pers.', r.preparation && 'Préparation : ' + r.preparation, r.cuisson && 'Cuisson : ' + r.cuisson].filter(Boolean).map(esc).join(' · ')}</p>
  ${bloc('Matériel', r.materiel)}${bloc('Ingrédients', r.ingredients)}${bloc('Étapes', r.etapes)}${bloc('Astuce du Chef', r.astuce)}${bloc('Mon petit mot', r.note)}
  <p><a class="btn plein grand" href="#/cuisine/${esc(r.id)}">Je cuisine</a></p>
  <div class="grille"><button id="fav">${r.favori ? '★ Favorite' : '☆ Mettre en favori'}</button><a class="btn plein" href="#/modifier/${esc(r.id)}">Modifier</a></div>
  <p><button class="danger" id="sup">Supprimer</button></p>`;
  document.getElementById('fav').onclick = async () => { r.favori = !r.favori; r.modifie = Date.now(); await sauver(r); voir(id); };
  document.getElementById('sup').onclick = async () => { if (confirm(`Supprimer « ${r.titre} » ?`)) { await effacer(id); aller('#/recettes'); } };
}

function formulaire(r, retour) {
  const champ = (n, t) => `<label for="${n}">${t}</label><input id="${n}" value="${esc(r[n])}">`;
  const zone = (n, t) => `<label for="${n}">${t}</label><textarea id="${n}">${esc(r[n])}</textarea>`;
  app.innerHTML = `<a class="btn" href="${esc(retour)}">← Retour</a><h2>${r.id ? 'Modifier' : 'Nouvelle recette'}</h2><form>
  ${champ('titre', 'Titre')}<label for="categorie">Catégorie</label><select id="categorie">${CATS.map(c => `<option ${c === (r.categorie || 'Plat') ? 'selected' : ''}>${c}</option>`).join('')}</select>
  ${champ('personnes', 'Personnes')}${champ('preparation', 'Préparation (minutes)')}${champ('cuisson', 'Cuisson (minutes)')}${champ('materiel', 'Matériel')}
  ${zone('ingredients', 'Ingrédients (un par ligne)')}${zone('etapes', 'Étapes')}${zone('astuce', 'Astuce du Chef')}${zone('note', 'Mon petit mot')}
  <label for="photo">Photo du plat</label><input id="photo" type="file" accept="image/*">
  <label><input type="checkbox" id="aTester" style="width:auto" ${r.aTester ? 'checked' : ''}> Idée à tester</label>
  <p><button class="plein grand">Enregistrer</button></p></form>`;
  app.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const n = { ...r, id: r.id || nouvelId(), modifie: Date.now() };
    for (const k of ['titre','categorie','personnes','preparation','cuisson','materiel','ingredients','etapes','astuce','note']) n[k] = document.getElementById(k).value.trim();
    if (!n.titre) return alert('Donne un titre à ta recette.');
    n.aTester = document.getElementById('aTester').checked;
    try {
      const f = document.getElementById('photo').files[0];
      if (f) n.photo = await reduire(f);
      await sauver(n);
    } catch (err) { return alert('La recette n\'a pas pu être enregistrée.'); }
    aller('#/voir/' + n.id);
  };
}

function coller() {
  app.innerHTML = `<a class="btn" href="#/recettes">← Mes recettes</a><h2>Coller une fiche</h2>
  <p class="note">Demande au Chef « fais-moi la fiche », copie sa réponse, puis colle-la ici.</p>
  <label for="f">La fiche</label><textarea id="f" style="min-height:360px">${esc(partage)}</textarea>
  <p><button class="plein grand" id="ok">Vérifier la fiche</button></p>`;
  document.getElementById('ok').onclick = () => {
    const fiche = lireFiche(document.getElementById('f').value);
    if (!fiche.titre) return alert('Je ne trouve pas la ligne TITRE : dans ce texte.');
    if (!fiche.ingredients && !fiche.etapes) return alert('Je ne trouve ni les ingrédients ni les étapes. Redemande « fais-moi la fiche » au Chef et copie toute sa réponse.');
    partage = '';
    formulaire(fiche, '#/recettes');
  };
}

function sauvegarde() {
  app.innerHTML = `<a class="btn" href="#/">← Accueil</a><h2>Mettre mes recettes à l'abri</h2>
  <p class="note">Enregistre le fichier, puis range-le dans le Drive de mesrecettes.</p>
  <button class="plein grand" id="exp">Créer ma sauvegarde</button>
  <label for="imp">Récupérer une sauvegarde</label><input id="imp" type="file" accept=".json,application/json">`;
  document.getElementById('exp').onclick = async () => {
    const blob = new Blob([JSON.stringify({ app: 'cuisine-hilda', version: 1, recettes: await toutes(), frigo: lire('frigo', []), menus: lire('menus', {}) })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `recettes-hilda-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    localStorage.setItem('sauvegarde', Date.now());
  };
  document.getElementById('imp').onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      if (d.app !== 'cuisine-hilda' || !Array.isArray(d.recettes)) throw new Error('format');
      let n = 0;
      for (const r of d.recettes) {
        if (typeof r.id !== 'string' || typeof r.titre !== 'string') continue;
        const ancienne = await une(r.id);
        if (!ancienne || (r.modifie || 0) > (ancienne.modifie || 0)) { await sauver(r); n++; }
      }
      if (Array.isArray(d.frigo)) ecrire('frigo', [...new Set([...lire('frigo', []), ...d.frigo])]);
      if (d.menus) ecrire('menus', { ...d.menus, ...lire('menus', {}) });
      alert(n + ' recette(s) récupérée(s).');
      aller('#/recettes');
    } catch (err) { alert('Ce fichier n\'est pas une sauvegarde lisible.'); }
  };
}

// ——— Je cuisine ———
const style = document.createElement('style');
style.textContent = `.etape{font:32px/1.4 Georgia,serif;margin:18px 0;white-space:pre-line}
#minuteurs{position:sticky;bottom:0;max-width:800px;margin:0 auto;padding:0 20px}
#minuteurs button{width:100%;margin-bottom:8px;background:#33291F;color:#FFF6E2}
#minuteurs button.fini{background:#8E3B2A;border-color:#8E3B2A}
button:disabled{opacity:.35}`;
document.head.appendChild(style);
const barre = document.body.appendChild(document.createElement('div'));
barre.id = 'minuteurs';
let minuteurs = [], audio, verrou, enCours = { id: null, n: 0 };
const simple = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function decouper(texte) {
  return String(texte || '').replace(/[ \t]+(?=\d{1,2}[.)]\s+\p{Lu})/gu, '\n').split('\n')
    .map(l => l.replace(/^\s*(?:\d{1,2}\s*[.)]|[-•*])\s*/, '').trim()).filter(Boolean);
}
function durees(texte) {
  const re = /(\d+)\s*(?:heures?|h)(?!\p{L})(?:\s*(\d+))?|(\d+)(?:\s*(?:à|-|–)\s*\d+)?\s*(?:minutes?|min|mn)(?!\p{L})|(\d+)\s*(?:secondes?|sec)(?!\p{L})/giu;
  return [...String(texte).matchAll(re)].map(m => m[1] ? m[1] * 3600 + (m[2] || 0) * 60 : m[3] ? m[3] * 60 : Number(m[4])).filter(Boolean);
}
function ingredientsDe(etape, liste) {
  const vides = ['avec','pour','dans','cuillere','cuilleres','soupe','cafe','gramme','grammes','pincee','sachet','belle','belles','petit','petite','gros','grosse','frais','fraiche'];
  const mots = s => simple(s).split(/[^a-z]+/).map(m => m.replace(/[sx]$/, '')).filter(m => m.length > 2 && !vides.includes(m));
  const dans = new Set(mots(etape));
  return String(liste || '').split('\n').filter(l => mots(l).some(m => dans.has(m)));
}
const duree = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };

async function eveiller() {
  try { if ('wakeLock' in navigator && !verrou) { verrou = await navigator.wakeLock.request('screen'); verrou.onrelease = () => { verrou = null; }; } } catch (e) { verrou = null; }
}
function dormir() { if (verrou) verrou.release(); verrou = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && location.hash.startsWith('#/cuisine/')) eveiller(); });

function lancer(secondes, nom) {
  try { audio = audio || new AudioContext(); audio.resume(); } catch (e) { audio = null; }
  minuteurs.push({ fin: Date.now() + secondes * 1000, nom });
  tic();
}
function bip() {
  if (navigator.vibrate) navigator.vibrate(400);
  if (!audio) return;
  const o = audio.createOscillator();
  o.frequency.value = 880; o.connect(audio.destination); o.start(); o.stop(audio.currentTime + .4);
}
function tic() {
  while (barre.children.length > minuteurs.length) barre.lastChild.remove();
  minuteurs.forEach((m, i) => {
    let b = barre.children[i];
    if (!b) b = barre.appendChild(document.createElement('button'));
    const reste = Math.max(0, Math.ceil((m.fin - Date.now()) / 1000));
    b.textContent = reste ? `⏱ ${duree(reste)} · ${m.nom} (arrêter)` : `C'est prêt ! ${m.nom} (arrêter)`;
    b.className = reste ? '' : 'fini';
    b.onclick = () => { if (!reste || confirm('Arrêter ce minuteur ?')) { minuteurs.splice(minuteurs.indexOf(m), 1); tic(); } };
  });
  if (minuteurs.some(m => m.fin <= Date.now())) bip();
}
setInterval(tic, 1000);

async function choisir() {
  const liste = (await toutes()).filter(r => decouper(r.etapes).length).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  app.innerHTML = `<a class="btn" href="#/">← Accueil</a><h2>Qu'est-ce qu'on cuisine ?</h2>` +
    (liste.map(r => `<a class="btn carte" href="#/cuisine/${esc(r.id)}">${r.photo ? `<img src="${esc(r.photo)}" alt="">` : ''}<span>${esc(r.titre)}</span></a>`).join('') ||
    '<p class="note">Ajoute d\'abord une recette avec ses étapes dans Mes recettes.</p>');
}

async function cuisiner(id) {
  const r = await une(id);
  const etapes = r ? decouper(r.etapes) : [];
  if (!etapes.length) return aller('#/cuisine');
  if (enCours.id !== id) enCours = { id, n: 0 };
  eveiller();
  const montrer = () => {
    const n = enCours.n = Math.max(0, Math.min(enCours.n, etapes.length)); // 0 = préparatifs
    const texte = n ? etapes[n - 1] : '';
    const ing = n ? ingredientsDe(texte, r.ingredients) : [];
    app.innerHTML = `<a class="btn" href="#/voir/${esc(r.id)}">← ${esc(r.titre)}</a>` + (n ?
      `<h2>Étape ${n} sur ${etapes.length}</h2><p class="etape">${esc(texte)}</p>
       ${ing.length ? `<p class="note texte">${esc(ing.join('\n'))}</p>` : ''}
       ${durees(texte).map(s => `<p><button data-s="${s}">⏱ Lancer ${duree(s)}</button></p>`).join('')}
       <details><summary>Tous les ingrédients</summary><p class="texte">${esc(r.ingredients)}</p></details>` :
      `<h2>On prépare tout</h2>${r.materiel ? `<p class="note texte">${esc(r.materiel)}</p>` : ''}<p class="texte">${esc(r.ingredients)}</p>`) +
      `<div class="grille"><button id="avant" ${n ? '' : 'disabled'}>← Retour</button><button class="plein" id="apres">${n === etapes.length ? 'Terminé !' : n ? 'Suite →' : 'C\'est parti →'}</button></div>`;
    app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => lancer(Number(b.dataset.s), 'étape ' + n));
    document.getElementById('avant').onclick = () => { enCours.n--; window.scrollTo(0, 0); montrer(); };
    document.getElementById('apres').onclick = () => {
      if (n === etapes.length) { enCours = { id: null, n: 0 }; return aller(confirm('Bravo ! Ajouter une photo et un petit mot ?') ? '#/modifier/' + r.id : '#/voir/' + r.id); }
      enCours.n++; window.scrollTo(0, 0); montrer();
    };
  };
  montrer();
}

// ——— Frigo, menus, inspirations, santé, défi ———
style.textContent += `.nuit{background:#2A211A;color:#FFF6E2}.nuit .note{background:#3A2E24}.nuit button,.nuit .btn,.nuit select,.nuit input{background:#3A2E24;color:#FFF6E2}.nuit .plein{background:#4C6244}
.puces{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0}.page .carte{margin:10px 0}
.livre{background:#FFFDF7;border:2px solid #C9A57F;border-radius:22px;padding:18px 24px;min-height:420px}
.livre h2{color:#80512E}`;

const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch (e) { return defaut; } };
const ecrire = (cle, v) => localStorage.setItem(cle, JSON.stringify(v));
const retour = '<a class="btn" href="#/">← Accueil</a>';

async function demander(texte) {
  try {
    await navigator.clipboard.writeText(texte);
    alert('Ta demande est copiée. Dans Claude, ouvre le projet La cuisine de Hilda, appuie longuement dans le message puis touche Coller.');
    location.href = 'https://claude.ai/projects';
  } catch (e) { prompt('Copie ce texte, puis colle-le dans Claude :', texte); }
}

async function frigo() {
  const stock = lire('frigo', []), liste = await toutes();
  const possibles = liste.map(r => ({ r, n: stock.filter(i => ingredientsDe(i, r.ingredients).length).length }))
    .filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 6);
  app.innerHTML = `${retour}<h2>Mon frigo</h2>
  <form><label for="ing">J'ai…</label><input id="ing" placeholder="courgettes, chèvre, œufs"><p><button class="plein">Ajouter</button></p></form>
  <div class="puces">${stock.map((i, k) => `<button data-k="${k}">${esc(i)} ✕</button>`).join('') || '<p class="note">Ton frigo est vide ici. Ajoute ce que tu as sous la main.</p>'}</div>
  ${stock.length ? '<button class="plein grand" id="chef">Demander des idées au Chef</button>' : ''}
  <p class="note">Montre au chef tes ingrédients : dans Claude, touche + et prends-les en photo.</p>
  ${possibles.length ? '<h3>Dans mes recettes</h3>' + possibles.map(x => `<a class="btn carte" href="#/voir/${esc(x.r.id)}">${esc(x.r.titre)} (${x.n} ingrédient${x.n > 1 ? 's' : ''} du frigo)</a>`).join('') : ''}`;
  app.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const nouveaux = document.getElementById('ing').value.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
    ecrire('frigo', [...new Set([...stock, ...nouveaux])]); frigo();
  };
  app.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { stock.splice(Number(b.dataset.k), 1); ecrire('frigo', stock); frigo(); });
  const chef = document.getElementById('chef');
  if (chef) chef.onclick = () => demander(`Chef, j'ai : ${stock.join(', ')}. Propose-moi deux ou trois idées de saison, avec peu d'achats en plus.`);
}

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const SERVICES = ['Entrée', 'Plat', 'Dessert'];
async function menus(vue) {
  const liste = (await toutes()).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  const m = lire('menus', {}), invites = vue === 'invites';
  const cases = invites ? SERVICES : JOURS;
  const choix = c => `<label for="m-${c}">${c}</label><select id="m-${c}" data-c="${c}"><option value="">Rien de prévu</option>${liste.map(r => `<option value="${esc(r.id)}" ${m[c] === r.id ? 'selected' : ''}>${esc(r.titre)}</option>`).join('')}</select>`;
  const prevues = cases.map(c => liste.find(r => r.id === m[c])).filter(Boolean);
  app.innerHTML = `${retour}<h2>${invites ? 'Je reçois' : 'Ma semaine'}</h2>
  <div class="grille"><a class="btn ${invites ? '' : 'plein'}" href="#/menus">Ma semaine</a><a class="btn ${invites ? 'plein' : ''}" href="#/menus/invites">Je reçois</a></div>
  ${invites ? `<label for="nb">Nombre de convives</label><input id="nb" type="number" min="1" value="${esc(m.convives || 6)}">` : ''}
  ${cases.map(choix).join('')}
  ${prevues.length ? `<h3>Ma liste de courses</h3><p>Quantités de chaque fiche, à ajuster au nombre de personnes.</p>${prevues.map(r => `<p class="note texte"><b>${esc(r.titre)}${r.personnes ? ' (' + esc(r.personnes) + ' pers.)' : ''}</b>\n${esc(r.ingredients)}</p>`).join('')}` : ''}
  <p><button class="plein grand" id="chef">${invites ? 'Composer avec le Chef' : 'Idées pour ma semaine'}</button></p>`;
  app.querySelectorAll('[data-c]').forEach(x => x.onchange = () => { m[x.dataset.c] = x.value; ecrire('menus', m); menus(vue); });
  if (invites) document.getElementById('nb').onchange = e => { m.convives = e.target.value; ecrire('menus', m); };
  const deja = cases.map(c => { const r = liste.find(x => x.id === m[c]); return r ? `${c} : ${r.titre}` : ''; }).filter(Boolean).join(' ; ');
  document.getElementById('chef').onclick = () => demander(invites
    ? `Chef, je reçois ${m.convives || 6} personnes. ${deja ? 'Déjà choisi : ' + deja + '. ' : ''}Compose un menu entrée, plat, dessert, avec le rétro-planning et la liste de courses.`
    : `Chef, aide-moi à organiser mes repas de la semaine selon la saison, en réutilisant les ingrédients. ${deja ? 'Déjà prévu : ' + deja + '.' : ''}`);
}

const PAGES = [
  ['Hiver', 'Courge rôtie, beurre noisette et sauge', 'Le beurre noisette apporte un goût de fruit sec qui prolonge la douceur de la courge.'],
  ['Hiver', 'Saint-Jacques, poireau fondant et agrumes', 'L\'acidité de l\'agrume réveille le sucré de la noix de Saint-Jacques.'],
  ['Printemps', 'Asperges, œuf mollet et mousseline à l\'orange', 'L\'orange arrondit la petite amertume de l\'asperge.'],
  ['Printemps', 'Agneau, petits pois à la menthe', 'La fraîcheur de la menthe allège le gras de l\'agneau.'],
  ['Été', 'Tomates, fraises et basilic', 'Fraise et tomate partagent des notes fruitées et acidulées.'],
  ['Été', 'Pêches rôties au romarin', 'Le romarin apporte une note résineuse qui empêche le dessert d\'être trop sucré.'],
  ['Automne', 'Cocotte de champignons au miso', 'Deux sources d\'umami qui se renforcent, comme deux voix à l\'unisson.'],
  ['Automne', 'Poire, chocolat et poivre', 'Le poivre fait ressortir le fruité du cacao.']
];
function saison() { return ['Hiver', 'Hiver', 'Printemps', 'Printemps', 'Printemps', 'Été', 'Été', 'Été', 'Automne', 'Automne', 'Automne', 'Hiver'][new Date().getMonth()]; }
let feuille = null;
function inspirations() {
  if (feuille === null) feuille = Math.max(0, PAGES.findIndex(p => p[0] === saison()));
  const [quand, titre, texte] = PAGES[feuille];
  app.innerHTML = `${retour}<h2>Mes inspirations</h2>
  <div class="livre"><p>${quand} · page ${feuille + 1} sur ${PAGES.length}</p><h2>${esc(titre)}</h2><p class="etape">${esc(texte)}</p><p><button class="plein" id="chef">Le Chef, raconte-moi</button></p></div>
  <div class="grille"><button id="avant">← Page</button><button id="apres">Page →</button></div>
  <h3>Mes sites favoris</h3><div class="grille"><a class="btn" target="_blank" rel="noopener" href="https://www.750g.com">750g</a><a class="btn" target="_blank" rel="noopener" href="https://www.marmiton.org">Marmiton</a><a class="btn" target="_blank" rel="noopener" href="https://www.academiedugout.fr">Académie du Goût</a></div>`;
  const tourner = d => { feuille = (feuille + d + PAGES.length) % PAGES.length; inspirations(); };
  document.getElementById('avant').onclick = () => tourner(-1);
  document.getElementById('apres').onclick = () => tourner(1);
  document.getElementById('chef').onclick = () => demander(`Chef, inspire-moi avec : ${titre}. Propose deux façons de le cuisiner.`);
}

const SANTE = [
  { id: 'sante-lentilles', titre: 'Velouté de lentilles corail au citron', categorie: 'Entrée', personnes: '4', preparation: '10', cuisson: '25',
    pourquoi: 'Les lentilles apportent des fibres et des protéines végétales. La vitamine C du citron aide à absorber leur fer.',
    ingredients: '200 g lentilles corail\n1 oignon\n2 carottes\n1 cuillère à soupe huile d\'olive\n1 litre eau\n1 citron\n1 cuillère à café cumin', etapes: 'Fais suer l\'oignon et les carottes dans l\'huile 5 min.\nAjoute les lentilles rincées, le cumin et l\'eau, puis cuis 20 min.\nMixe, ajoute le jus du citron et sale.' },
  { id: 'sante-saumon', titre: 'Saumon doux, fenouil et orange', categorie: 'Plat', personnes: '2', preparation: '15', cuisson: '20',
    pourquoi: 'Le saumon est riche en oméga-3. Le fenouil apporte des fibres et du croquant.',
    ingredients: '2 pavés de saumon\n2 fenouils\n1 orange\n1 cuillère à soupe huile d\'olive', etapes: 'Émince le fenouil et arrose-le d\'huile et de jus d\'orange.\nEnfourne le fenouil à 180 °C pendant 8 min.\nPose le saumon dessus et cuis encore 12 min. Vérifie qu\'il est cuit à ton goût.' },
  { id: 'sante-pommes', titre: 'Pommes au four, noix et cannelle', categorie: 'Dessert', personnes: '4', preparation: '10', cuisson: '30',
    pourquoi: 'La pomme avec sa peau garde ses fibres, et la noix apporte de bons gras. Peu de sucre ajouté.',
    ingredients: '4 pommes\n40 g noix\n1 cuillère à café cannelle\n2 cuillères à café miel', etapes: 'Évide les pommes sans percer le fond.\nGarnis-les de noix, de cannelle et de miel.\nEnfourne à 180 °C pendant 30 min.' }
];
async function sante() {
  const garde = new Set((await toutes()).map(r => r.id));
  app.innerHTML = `${retour}<h2>Santé et plaisir</h2><p>Des repères généraux, pas un avis médical.</p>` + SANTE.map(r =>
    `<div class="note"><h3>${esc(r.titre)}</h3><p><b>Pourquoi c'est bon :</b> ${esc(r.pourquoi)}</p><p><button data-id="${r.id}">${garde.has(r.id) ? 'Voir la recette' : 'Garder dans mes recettes'}</button></p></div>`).join('');
  app.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => {
    const { pourquoi, ...r } = SANTE.find(x => x.id === b.dataset.id);
    if (!garde.has(r.id)) await sauver({ ...r, astuce: pourquoi, modifie: Date.now() });
    aller('#/voir/' + r.id);
  });
}

const DEFIS = ['Et si tu tentais un beurre noisette au miso ?', 'Cette semaine : un œuf parfait, cuit à basse température.', 'Réinvente la soupe à l\'oignon.', 'Ose une vinaigrette aux agrumes rôtis.', 'Essaie un jus corsé à partir de tes sucs de cuisson.', 'Ajoute du croquant : un crumble salé au parmesan.', 'Cuisine un légume de saison de la racine aux fanes comestibles.'];
const defi = () => DEFIS[Math.floor(Date.now() / (7 * 864e5)) % DEFIS.length];

function aller(h) { if (location.hash === h) route(); else location.hash = h; }
function route() {
  const [, page = '', id] = location.hash.split('/');
  window.scrollTo(0, 0);
  document.body.className = page === 'menus' && id === 'invites' ? 'nuit' : '';
  if (page === 'frigo') { dormir(); return frigo(); }
  if (page === 'menus') { dormir(); return menus(id); }
  if (page === 'inspirations') { dormir(); return inspirations(); }
  if (page === 'sante') { dormir(); return sante(); }
  if (page !== 'cuisine' || !id) dormir();
  if (page === 'cuisine') return id ? cuisiner(id) : choisir();
  if (page === 'recettes') return recettes();
  if (page === 'voir') return voir(id);
  if (page === 'nouvelle') return formulaire({}, '#/recettes');
  if (page === 'modifier') return une(id).then(r => r ? formulaire(r, '#/voir/' + id) : aller('#/recettes'));
  if (page === 'coller') return coller();
  if (page === 'sauvegarde') return sauvegarde();
  if (page === 'bientot') { app.innerHTML = '<a class="btn" href="#/">← Accueil</a><h2>Bientôt en cuisine</h2><p class="note">Ce module mijote encore.</p>'; return; }
  return accueil();
}

(async () => {
  try { db = await ouvrir(); }
  catch (e) { app.textContent = 'Le carnet ne peut pas s\'ouvrir sur ce navigateur.'; return; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  const p = new URLSearchParams(location.search);
  partage = p.get('text') || '';
  if (partage) history.replaceState(null, '', location.pathname + '#/coller');
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
