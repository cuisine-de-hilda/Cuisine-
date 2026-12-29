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

// Photos Pexels (licence libre) : un numéro par image, à changer ici pour en choisir une autre.
const PHOTOS = { accueil: 1631899, cuisine: 4253293, frigo: 7110155, recettes: 8175359, menus: 30485896,
  inspirations: 23330929, sante: 15795821, fiches: 16449881, marche: 31930012, restes: 30745118, livre: 8845419 };
const photo = (nom, largeur) => `https://images.pexels.com/photos/${PHOTOS[nom]}/pexels-photo-${PHOTOS[nom]}.jpeg?auto=compress&cs=tinysrgb&w=${largeur}`;
const tuile = (page, titre) => `<a class="btn tuile" href="#/${page}"><img src="${photo(page, 500)}" alt="" onerror="this.remove()"><span>${titre}</span></a>`;

async function accueil() {
  const liste = await toutes();
  const dernier = Number(localStorage.getItem('sauvegarde') || 0);
  const rappel = liste.length && Date.now() - dernier > 14 * 864e5;
  app.innerHTML = `<h1>La cuisine de Hilda</h1>
  <p class="sous">Qu'est-ce qui te ferait plaisir aujourd'hui ?</p>
  <img class="hero accueil" src="${photo('accueil', 1200)}" alt="Table chaleureuse pour le dîner" onerror="this.onerror=null;this.src='hero.svg'">
  ${rappel ? '<p class="note"><a href="#/sauvegarde">Pense à mettre tes recettes à l\'abri.</a></p>' : ''}
  <a class="btn plein grand" href="https://claude.ai/projects">Parler à mon Chef</a>
  <p><a class="btn grand" href="#/cesoir">Ce soir, on mange quoi ?</a></p>
  <div class="grille">
    ${tuile('cuisine', 'Je cuisine')}${tuile('frigo', 'Mon frigo')}${tuile('recettes', 'Mes recettes')}${tuile('menus', 'Mes menus')}${tuile('inspirations', 'Mes inspirations')}${tuile('sante', 'Santé et plaisir')}
  </div>
  <div class="grille">
    ${tuile('fiches', 'Les fiches du Chef')}${tuile('marche', 'Le marché de saison')}${tuile('restes', 'Cuisiner les restes')}${tuile('livre', 'Le livre de Hilda')}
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
  ${bloc('Matériel', r.materiel)}${base(r) ? `<h3>Pour combien ?</h3><div class="grille" style="grid-template-columns:1fr 2fr 1fr;align-items:center"><button id="moins" aria-label="Moins de convives">−</button><b style="text-align:center">${convives(r)} pers.</b><button id="plus" aria-label="Plus de convives">+</button></div>${coef(r) !== 1 ? `<p class="note">Quantités recalculées (fiche prévue pour ${base(r)}). Les temps de cuisson, les moules et les quantités citées dans les étapes restent à surveiller.</p>` : ''}` : ''}${bloc('Ingrédients', ajuster(r.ingredients, coef(r)))}${bloc('Étapes', r.etapes)}${bloc('Astuce du Chef', r.astuce)}${bloc('Mon petit mot', r.note)}
  <p><a class="btn plein grand" href="#/cuisine/${esc(r.id)}">Je cuisine</a></p>
  <div class="grille"><button id="fav">${r.favori ? '★ Favorite' : '☆ Mettre en favori'}</button><a class="btn plein" href="#/modifier/${esc(r.id)}">Modifier</a></div>
  <p><button class="danger" id="sup">Supprimer</button></p>`;
  if (base(r)) for (const [b, d] of [['moins', -1], ['plus', 1]]) document.getElementById(b).onclick = () => { const y = window.scrollY; changerConvives(r, d); voir(id).then(() => window.scrollTo(0, y)); };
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
  const quantites = ajuster(r.ingredients, coef(r));
  const montrer = () => {
    taire();
    const n = enCours.n = Math.max(0, Math.min(enCours.n, etapes.length)); // 0 = préparatifs
    const texte = n ? etapes[n - 1] : '';
    const ing = n ? ingredientsDe(texte, quantites) : [];
    app.innerHTML = `<a class="btn" href="#/voir/${esc(r.id)}">← ${esc(r.titre)}</a>` + (n ?
      `<h2>Étape ${n} sur ${etapes.length}</h2><p class="etape">${esc(texte)}</p>
       ${ing.length ? `<p class="note texte">${esc(ing.join('\n'))}</p>` : ''}
       ${durees(texte).map(s => `<p><button data-s="${s}">⏱ Lancer ${duree(s)}</button></p>`).join('')}
       <details><summary>Tous les ingrédients</summary><p class="texte">${esc(quantites)}</p></details>` :
      `<h2>On prépare tout</h2>${r.materiel ? `<p class="note texte">${esc(r.materiel)}</p>` : ''}<p class="texte">${esc(quantites)}</p>`) +
      (coef(r) !== 1 ? `<p class="note">Pour ${convives(r)} personnes. Vérifie les temps et les quantités citées dans les étapes.</p>` : '') +
      (peutLire ? `<div class="grille"><button id="lire">🔊 Lis-moi</button><button id="auto">${lire('voixAuto', false) ? 'Lecture auto : oui' : 'Lecture auto : non'}</button></div>` : '') +
      `<div class="grille"><button id="avant" ${n ? '' : 'disabled'}>← Retour</button><button class="plein" id="apres">${n === etapes.length ? 'Terminé !' : n ? 'Suite →' : 'C\'est parti →'}</button></div>`;
    if (peutLire) {
      const aDire = n ? `Étape ${n}. ${texte}${ing.length ? '. Il te faut : ' + ing.join(', ') : ''}` : `On prépare tout. ${quantites}`;
      document.getElementById('lire').onclick = () => direTexte(aDire);
      document.getElementById('auto').onclick = () => { ecrire('voixAuto', !lire('voixAuto', false)); montrer(); };
      if (lire('voixAuto', false)) direTexte(aDire);
    }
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
.defi button{color:#33291F}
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
  ${prevues.length ? `<h3>Ma liste de courses</h3><p>${invites ? 'Quantités recalculées pour tes convives, à vérifier.' : 'Quantités selon le nombre choisi sur chaque fiche.'}</p>${prevues.map(r => `<p class="note texte"><b>${esc(r.titre)}${base(r) ? ' (' + (invites ? Number(m.convives || 6) : convives(r)) + ' pers.)' : ''}</b>\n${esc(ajuster(r.ingredients, base(r) ? (invites ? Number(m.convives || 6) / base(r) : coef(r)) : 1))}</p>`).join('')}` : ''}
  <p><button class="plein grand" id="chef">${invites ? 'Composer avec le Chef' : 'Idées pour ma semaine'}</button></p>`;
  app.querySelectorAll('[data-c]').forEach(x => x.onchange = () => { m[x.dataset.c] = x.value; ecrire('menus', m); menus(vue); });
  if (invites) document.getElementById('nb').onchange = e => { m.convives = e.target.value; ecrire('menus', m); menus(vue); };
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

// ——— Quantités ajustables ———
const FRACTIONS = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3 };
const NOMBRE = '(?:\\d+\\s*\\/\\s*\\d+|\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])';
const enNombre = t => {
  if (t.includes('/')) { const [a, b] = t.split('/').map(Number); return a / b; }
  const f = t.match(/[½¼¾⅓⅔]/);
  return (parseFloat(t.replace(',', '.')) || 0) + (f ? FRACTIONS[f[0]] : 0);
};
const joli = x => {
  if (x >= 20) return String(Math.round(x));
  const e = Math.floor(x), d = x - e;
  const f = [['¼', .25], ['⅓', 1 / 3], ['½', .5], ['⅔', 2 / 3], ['¾', .75]].find(([, v]) => Math.abs(d - v) < .04);
  if (f) return (e ? e + ' ' : '') + f[0];
  return String(Math.round(x * 10) / 10).replace('.', ',');
};
// Seul le nombre en tête de ligne (ou juste après « nom : ») est recalculé
function ajuster(texte, k) {
  if (k === 1) return String(texte || '');
  const re = new RegExp(`^(\\s*(?:[-•*]\\s*)?(?:[^\\d:]+:\\s*)?)(${NOMBRE})(\\s*(?:à|-|–)\\s*)?(${NOMBRE})?`);
  return String(texte || '').split('\n').map(l => l.replace(re, (t, debut, a, lien, b) =>
    debut + joli(enNombre(a) * k) + (lien || '') + (b ? (lien ? joli(enNombre(b) * k) : b) : ''))).join('\n');
}
const base = r => parseInt(r.personnes, 10) || 0;
const convives = r => lire('portions', {})[r.id] || base(r);
const coef = r => base(r) ? convives(r) / base(r) : 1;
function changerConvives(r, d) {
  const p = lire('portions', {});
  p[r.id] = Math.max(1, Math.min(50, convives(r) + d));
  ecrire('portions', p);
}

// ——— Lecture à voix haute ———
const peutLire = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
function taire() { if (peutLire) speechSynthesis.cancel(); }
function direTexte(texte) {
  if (!peutLire) return;
  taire();
  const u = new SpeechSynthesisUtterance(texte.replace(/°C/g, ' degrés').replace(/\n/g, '. '));
  u.lang = 'fr-FR'; u.rate = .9;
  const voix = speechSynthesis.getVoices().find(v => /^fr/i.test(v.lang) && v.localService) || speechSynthesis.getVoices().find(v => /^fr/i.test(v.lang));
  if (voix) u.voice = voix;
  u.onerror = e => { if (!['canceled', 'interrupted'].includes(e.error)) alert('La tablette n\'arrive pas à lire à voix haute pour le moment.'); };
  speechSynthesis.speak(u);
}
if (peutLire) speechSynthesis.getVoices();

// ——— Le marché de saison (repères pour la France métropolitaine) ———
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
// nom, mois de saison, idée, mot recherché dans les recettes
const MARCHE = [
  ['Poireau', [1,2,3,9,10,11,12], 'Fondu doucement au beurre, puis un trait de vinaigre de cidre.', 'poireau'],
  ['Courge', [1,9,10,11,12], 'Rôtie à l\'air fryer avec miso et miel.', 'courge|potimarron|butternut|potiron'],
  ['Endive', [1,2,3,11,12], 'Braisée à l\'orange, avec quelques noisettes.', 'endive'],
  ['Chou', [1,2,3,10,11,12], 'Saisi fort en cocotte, puis mouillé d\'un bouillon.', 'chou'],
  ['Carotte', [1,2,3,6,7,8,9,10,11,12], 'Rôtie au cumin, finie au citron.', 'carotte'],
  ['Saint-Jacques', [1,2,3,10,11,12], 'Saisie une minute par face, avec un beurre noisette.', 'saint-jacques'],
  ['Clémentine', [1,11,12], 'Le zeste dans une crème, le jus dans une vinaigrette.', 'clementine|mandarine'],
  ['Poire', [1,9,10,11,12], 'Pochée au poivre, avec du chocolat noir.', 'poire'],
  ['Pomme', [1,2,3,9,10,11,12], 'Caramélisée au beurre salé, façon tatin.', 'pomme(?!s? de terre)'],
  ['Asperge', [4,5,6], 'Rôtie, avec un œuf mollet et de l\'orange.', 'asperge'],
  ['Petit pois', [5,6,7], 'À la menthe, avec très peu de cuisson.', 'petits? pois'],
  ['Radis', [3,4,5,6], 'Les fanes en pesto, les radis juste beurrés.', 'radis'],
  ['Fraise', [5,6,7], 'Avec basilic et un tour de poivre.', 'fraise'],
  ['Rhubarbe', [4,5,6], 'Rôtie au sucre et à la vanille.', 'rhubarbe'],
  ['Tomate', [6,7,8,9], 'Salée à l\'avance pour concentrer son jus.', 'tomate'],
  ['Courgette', [5,6,7,8,9], 'Saisie vive, menthe et zeste de citron.', 'courgette'],
  ['Aubergine', [6,7,8,9], 'Fondante au miso et au sésame.', 'aubergine'],
  ['Pêche', [6,7,8,9], 'Rôtie au romarin.', 'peche'],
  ['Champignons des bois', [9,10,11], 'Poêlés à feu vif, sans les serrer.', 'cepe|girolle|champignon'],
  ['Figue', [8,9,10], 'Au four avec chèvre et miel.', 'figue'],
  ['Huîtres', [1,2,3,9,10,11,12], 'Une mignonette échalote et cidre.', 'huitre']
];
const contient = (r, motif) => new RegExp('(?<![a-z])(?:' + motif + ')[sx]?(?![a-z])').test(simple(r.titre + ' ' + r.ingredients).replace(/œ/g, 'oe'));
let moisVu = null;
async function marche() {
  if (moisVu === null) moisVu = new Date().getMonth();
  const liste = await toutes(), produits = MARCHE.filter(p => p[1].includes(moisVu + 1));
  app.innerHTML = `${retour}<h2>Le marché de ${MOIS[moisVu]}</h2><p>Repères pour la France.</p>
  <div class="grille"><button id="avant">← Mois</button><button id="apres">Mois →</button></div>` +
    produits.map((p, k) => `<div class="note"><h3>${esc(p[0])}</h3><p>${esc(p[2])}</p>${liste.filter(r => contient(r, p[3])).slice(0, 3).map(r => `<a class="btn carte" href="#/voir/${esc(r.id)}">${esc(r.titre)}</a>`).join('')}<button data-p="${k}">Demander au Chef</button></div>`).join('');
  document.getElementById('avant').onclick = () => { moisVu = (moisVu + 11) % 12; marche(); };
  document.getElementById('apres').onclick = () => { moisVu = (moisVu + 1) % 12; marche(); };
  app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => demander(`Chef, c'est la saison : ${produits[b.dataset.p][0]} (${MOIS[moisVu]}). Propose-moi deux ou trois idées, dont une audacieuse.`));
}

// ——— Ce soir, on mange quoi ? ———
let envie = { temps: 0, tour: 0 };
const minutes = v => {
  const t = String(v || ''), h = t.match(/(\d+)\s*(?:h(?![a-z])|heure)/i);
  if (h) { const m = t.slice(h.index + h[0].length).match(/\d+/); return h[1] * 60 + (m ? Number(m[0]) : 0); }
  return parseInt(t.match(/\d+/)?.[0], 10) || 0;
};
async function cesoir() {
  const stock = lire('frigo', []), mois = new Date().getMonth() + 1;
  const scores = (await toutes()).filter(r => !['Sauce', 'Dessert', 'Apéritif'].includes(r.categorie)).map(r => {
    const duree = minutes(r.preparation) + minutes(r.cuisson);
    const frigo = stock.filter(i => ingredientsDe(i, r.ingredients).length);
    const saison = MARCHE.filter(p => p[1].includes(mois) && contient(r, p[3])).map(p => p[0].toLowerCase());
    return { r, duree, frigo, saison, score: frigo.length * 2 + saison.length + (r.favori ? 1 : 0) };
  }).filter(x => !envie.temps || (x.duree && x.duree <= envie.temps)).sort((a, b) => b.score - a.score || a.r.titre.localeCompare(b.r.titre, 'fr'));
  if (envie.tour >= scores.length) envie.tour = 0;
  const trois = scores.slice(envie.tour, envie.tour + 3);
  app.innerHTML = `${retour}<h2>Ce soir, on mange quoi ?</h2>
  <label for="t">J'ai…</label><select id="t"><option value="0">tout mon temps</option><option value="30">30 minutes</option><option value="60">1 heure</option></select>` +
    (trois.map(x => `<a class="btn carte" href="#/voir/${esc(x.r.id)}">${x.r.photo ? `<img src="${esc(x.r.photo)}" alt="">` : ''}<span>${esc(x.r.titre)}<br><small>${esc([x.duree && x.duree + ' min', x.frigo.length && 'frigo : ' + x.frigo.join(', '), x.saison.length && 'de saison : ' + x.saison.join(', ')].filter(Boolean).join(' · '))}</small></span></a>`).join('') ||
    '<p class="note">Aucune recette de ton carnet ne correspond. Demande une idée au Chef !</p>') +
    `${scores.length > 3 ? '<p><button id="autres">Trois autres idées</button></p>' : ''}<p><button class="plein grand" id="chef">Surprends-moi, Chef</button></p>`;
  const t = document.getElementById('t');
  t.value = envie.temps; t.onchange = () => { envie = { temps: Number(t.value), tour: 0 }; cesoir(); };
  const autres = document.getElementById('autres');
  if (autres) autres.onclick = () => { envie.tour += 3; cesoir(); };
  document.getElementById('chef').onclick = () => demander(`Chef, qu'est-ce qu'on mange ce soir ? Nous sommes en ${MOIS[mois - 1]}, ${envie.temps ? "j'ai " + envie.temps + ' minutes' : "j'ai le temps"}.${stock.length ? " Dans mon frigo : " + stock.join(', ') + '.' : ''} Propose-moi trois idées.`);
}

// ——— Les fiches du Chef ———
const FICHES = [
 {
  "id": "chef-1",
  "saison": "Hiver",
  "style": "Familiale",
  "categorie": "Plat",
  "titre": "Bœuf mijoté à l'orange",
  "personnes": "6",
  "preparation": "25",
  "cuisson": "180",
  "materiel": "Cocotte en fonte",
  "ingredients": "1,2 kg de paleron\n3 carottes\n2 oignons\n50 cl de vin rouge\n1 orange\n2 cuillères à soupe de farine\n2 cuillères à soupe d'huile",
  "etapes": "Colore la viande en plusieurs fois dans l'huile chaude.\nFais revenir les oignons et les carottes 5 min.\nAjoute la farine, puis le vin en grattant le fond.\nAjoute la viande, le zeste et le jus d'orange, couvre et laisse mijoter 3 h à feu très doux.",
  "astuce": "Réchauffé le lendemain, il est encore meilleur."
 },
 {
  "id": "chef-2",
  "saison": "Hiver",
  "style": "Rapide",
  "categorie": "Entrée",
  "titre": "Velouté de poireaux et poire",
  "personnes": "4",
  "preparation": "15",
  "cuisson": "25",
  "materiel": "Casserole et mixeur",
  "ingredients": "3 poireaux\n1 poire\n1 pomme de terre\n80 cl de bouillon\n20 g de beurre",
  "etapes": "Fais fondre les poireaux émincés au beurre 8 min.\nAjoute la poire, la pomme de terre et le bouillon, puis cuis 15 min.\nMixe et poivre.",
  "astuce": "Garde un peu de poire crue en dés pour le croquant."
 },
 {
  "id": "chef-3",
  "saison": "Hiver",
  "style": "Chef",
  "categorie": "Entrée",
  "titre": "Saint-Jacques, beurre noisette et clémentine",
  "personnes": "4",
  "preparation": "10",
  "cuisson": "5",
  "materiel": "Poêle",
  "ingredients": "12 noix de Saint-Jacques\n40 g de beurre\n2 clémentines\n1 cuillère à soupe d'huile",
  "etapes": "Sèche très bien les Saint-Jacques.\nSaisis-les à l'huile bien chaude 1 min par face et réserve.\nFais blondir le beurre, puis ajoute le jus des clémentines.\nNappe et sers aussitôt.",
  "astuce": "La poêle doit chanter dès la première noix."
 },
 {
  "id": "chef-4",
  "saison": "Hiver",
  "style": "Familiale",
  "categorie": "Plat",
  "titre": "Endives au jambon gratinées",
  "personnes": "4",
  "preparation": "20",
  "cuisson": "50",
  "materiel": "Four",
  "ingredients": "8 endives\n8 tranches de jambon\n50 g de beurre\n50 g de farine\n60 cl de lait\n100 g de comté râpé",
  "etapes": "Braise les endives 20 min avec une noix du beurre, puis égoutte-les bien.\nFais une béchamel avec le reste du beurre, la farine et le lait.\nRoule chaque endive dans le jambon, nappe et ajoute le comté.\nEnfourne 30 min à 190 °C.",
  "astuce": "Presse les endives, sinon le gratin rend de l'eau."
 },
 {
  "id": "chef-5",
  "saison": "Hiver",
  "style": "Rapide",
  "categorie": "Dessert",
  "titre": "Poires pochées au poivre et chocolat",
  "personnes": "4",
  "preparation": "10",
  "cuisson": "25",
  "materiel": "Casserole",
  "ingredients": "4 poires\n100 g de sucre\n70 cl d'eau\n5 grains de poivre\n100 g de chocolat noir\n10 cl de crème",
  "etapes": "Porte l'eau, le sucre et le poivre à frémissement.\nPoche les poires pelées 20 min.\nFais fondre le chocolat dans la crème chaude.\nNappe les poires égouttées.",
  "astuce": "Un papier cuisson posé sur les poires les garde immergées."
 },
 {
  "id": "chef-6",
  "saison": "Hiver",
  "style": "Chef",
  "categorie": "Plat",
  "titre": "Magret, sauce au miel et agrumes",
  "personnes": "2",
  "preparation": "10",
  "cuisson": "20",
  "materiel": "Poêle",
  "ingredients": "1 magret de canard\n1 orange\n1 cuillère à soupe de miel\n1 cuillère à soupe de vinaigre de cidre",
  "etapes": "Quadrille le gras sans toucher la chair.\nCuis côté peau 10 min à feu moyen, en vidant la graisse.\nRetourne et cuis 4 min, puis laisse reposer 8 min.\nDéglace au vinaigre, ajoute miel et jus d'orange et réduis 3 min.",
  "astuce": "Commence dans une poêle froide : le gras fond et la peau croustille."
 },
 {
  "id": "chef-7",
  "saison": "Printemps",
  "style": "Rapide",
  "categorie": "Entrée",
  "titre": "Asperges, œuf mollet et vinaigrette à l'orange",
  "personnes": "4",
  "preparation": "15",
  "cuisson": "15",
  "materiel": "Casserole",
  "ingredients": "1 botte d'asperges vertes\n4 œufs\n1 orange\n3 cuillères à soupe d'huile d'olive",
  "etapes": "Cuis les œufs 6 min, puis passe-les à l'eau glacée.\nCuis les asperges 6 min à l'eau salée.\nFouette le jus d'orange avec l'huile.\nDresse avec les œufs ouverts en deux.",
  "astuce": "Les asperges doivent rester vertes et un peu fermes."
 },
 {
  "id": "chef-8",
  "saison": "Printemps",
  "style": "Familiale",
  "categorie": "Plat",
  "titre": "Navarin d'agneau aux petits légumes",
  "personnes": "6",
  "preparation": "30",
  "cuisson": "80",
  "materiel": "Cocotte en fonte",
  "ingredients": "1,2 kg d'épaule d'agneau\n300 g de carottes nouvelles\n300 g de navets\n200 g de petits pois\n2 oignons\n2 cuillères à soupe de concentré de tomate\n2 cuillères à soupe d'huile",
  "etapes": "Colore l'agneau à l'huile avec les oignons.\nAjoute le concentré, couvre d'eau à hauteur et mijote 50 min.\nAjoute carottes et navets pour 20 min.\nAjoute les petits pois 8 min avant de servir.",
  "astuce": "Écume au début pour une sauce nette."
 },
 {
  "id": "chef-9",
  "saison": "Printemps",
  "style": "Chef",
  "categorie": "Plat",
  "titre": "Cabillaud, petits pois à la menthe",
  "personnes": "4",
  "preparation": "20",
  "cuisson": "20",
  "materiel": "Four et mixeur",
  "ingredients": "4 pavés de cabillaud\n400 g de petits pois\n10 feuilles de menthe\n30 g de beurre\n1 citron",
  "etapes": "Cuis les petits pois 5 min.\nMixe-les avec la menthe, le beurre et un peu d'eau de cuisson.\nEnfourne le poisson 12 min à 180 °C, il doit être nacré et s'effeuiller.\nArrose de citron et pose sur la purée.",
  "astuce": "Une pincée de sel une heure avant raffermit le poisson ; garde-le au frais."
 },
 {
  "id": "chef-10",
  "saison": "Printemps",
  "style": "Rapide",
  "categorie": "Apéritif",
  "titre": "Pesto de fanes de radis",
  "personnes": "6",
  "preparation": "10",
  "cuisson": "0",
  "materiel": "Mixeur",
  "ingredients": "100 g de fanes de radis\n30 g de parmesan\n30 g d'amandes\n8 cl d'huile d'olive\n1 gousse d'ail",
  "etapes": "Lave soigneusement les fanes.\nMixe tous les ingrédients par à-coups.\nSers sur du pain grillé avec les radis.",
  "astuce": "Rien ne se perd, et c'est poivré juste comme il faut."
 },
 {
  "id": "chef-11",
  "saison": "Printemps",
  "style": "Familiale",
  "categorie": "Dessert",
  "titre": "Crumble rhubarbe et fraises",
  "personnes": "6",
  "preparation": "20",
  "cuisson": "40",
  "materiel": "Four",
  "ingredients": "500 g de rhubarbe\n250 g de fraises\n80 g de sucre\n150 g de farine\n100 g de beurre froid\n80 g de cassonade",
  "etapes": "Mélange la rhubarbe en tronçons, les fraises et le sucre.\nSable du bout des doigts farine, beurre et cassonade.\nCouvre les fruits sans tasser.\nEnfourne 40 min à 180 °C.",
  "astuce": "De gros morceaux de pâte donnent plus de croquant."
 },
 {
  "id": "chef-12",
  "saison": "Printemps",
  "style": "Chef",
  "categorie": "Dessert",
  "titre": "Crème légère vanille et fraises au poivre",
  "personnes": "4",
  "preparation": "20",
  "cuisson": "0",
  "materiel": "Fouet",
  "ingredients": "250 g de fraises\n25 cl de crème entière froide\n150 g de mascarpone\n30 g de sucre glace\n1 gousse de vanille",
  "etapes": "Fouette la crème, le mascarpone, le sucre et la vanille.\nCoupe les fraises et donne un tour de poivre.\nMonte en verrines et garde au frais 30 min.",
  "astuce": "Bol et fouet bien froids, la crème monte mieux."
 },
 {
  "id": "chef-13",
  "saison": "Été",
  "style": "Rapide",
  "categorie": "Entrée",
  "titre": "Tomates, fraises et basilic",
  "personnes": "4",
  "preparation": "15",
  "cuisson": "0",
  "materiel": "Saladier",
  "ingredients": "500 g de tomates\n200 g de fraises\n10 feuilles de basilic\n3 cuillères à soupe d'huile d'olive\n1 cuillère à soupe de vinaigre balsamique",
  "etapes": "Coupe les tomates et sale-les 10 min.\nAjoute les fraises.\nAssaisonne et déchire le basilic au dernier moment.",
  "astuce": "Sers à température ambiante, le froid endort les arômes."
 },
 {
  "id": "chef-14",
  "saison": "Été",
  "style": "Familiale",
  "categorie": "Plat",
  "titre": "Ratatouille en cocotte",
  "personnes": "6",
  "preparation": "30",
  "cuisson": "60",
  "materiel": "Cocotte en fonte",
  "ingredients": "2 aubergines\n3 courgettes\n2 poivrons\n5 tomates\n2 oignons\n2 gousses d'ail\n5 cuillères à soupe d'huile d'olive",
  "etapes": "Saisis chaque légume à part, 5 min chacun.\nRéunis tout avec l'ail dans la cocotte.\nLaisse compoter 35 min à feu doux, à demi couvert.",
  "astuce": "Cuits séparément, les légumes gardent chacun leur goût."
 },
 {
  "id": "chef-15",
  "saison": "Été",
  "style": "Rapide",
  "categorie": "Plat",
  "titre": "Poulet citron et courgettes à l'air fryer",
  "personnes": "4",
  "preparation": "15",
  "cuisson": "20",
  "materiel": "Air fryer",
  "ingredients": "4 filets de poulet\n3 courgettes\n1 citron\n2 cuillères à soupe d'huile d'olive\n1 cuillère à café de thym",
  "etapes": "Enrobe tout d'huile, de thym et de citron.\nCuis à 180 °C pendant 18 min en remuant à mi-cuisson.\nVérifie 74 °C au cœur du poulet avant de servir.",
  "astuce": "Ne tasse pas le panier : l'air doit circuler."
 },
 {
  "id": "chef-16",
  "saison": "Été",
  "style": "Chef",
  "categorie": "Entrée",
  "titre": "Gaspacho de pastèque et féta",
  "personnes": "4",
  "preparation": "20",
  "cuisson": "0",
  "materiel": "Mixeur",
  "ingredients": "800 g de pastèque\n2 tomates\n1 morceau de concombre\n100 g de féta\n2 cuillères à soupe d'huile d'olive",
  "etapes": "Mixe la pastèque, les tomates et le concombre.\nPlace au frais 2 h.\nSers avec la féta émiettée et l'huile.",
  "astuce": "Un trait de vinaigre réveille l'ensemble."
 },
 {
  "id": "chef-17",
  "saison": "Été",
  "style": "Familiale",
  "categorie": "Dessert",
  "titre": "Clafoutis aux pêches et romarin",
  "personnes": "6",
  "preparation": "15",
  "cuisson": "40",
  "materiel": "Four",
  "ingredients": "4 pêches\n3 œufs\n90 g de sucre\n90 g de farine\n30 cl de lait\n1 brin de romarin",
  "etapes": "Infuse le romarin 10 min dans le lait chaud, puis laisse tiédir.\nFouette les œufs, le sucre, la farine et le lait filtré.\nVerse sur les pêches en quartiers.\nEnfourne 40 min à 180 °C.",
  "astuce": "Il est cuit quand le centre ne tremble presque plus."
 },
 {
  "id": "chef-18",
  "saison": "Été",
  "style": "Chef",
  "categorie": "Plat",
  "titre": "Aubergines laquées miso et sésame",
  "personnes": "4",
  "preparation": "15",
  "cuisson": "30",
  "materiel": "Four",
  "ingredients": "2 aubergines\n2 cuillères à soupe de miso\n1 cuillère à soupe de miel\n1 cuillère à soupe d'huile de sésame\n1 cuillère à soupe de graines de sésame",
  "etapes": "Quadrille la chair des aubergines et huile-les.\nEnfourne 20 min à 200 °C.\nBadigeonne de miso et de miel.\nRemets 8 min et parsème de sésame.",
  "astuce": "Surveille la laque, elle colore très vite."
 },
 {
  "id": "chef-19",
  "saison": "Automne",
  "style": "Rapide",
  "categorie": "Plat",
  "titre": "Risotto aux champignons",
  "personnes": "4",
  "preparation": "15",
  "cuisson": "30",
  "materiel": "Cocotte",
  "ingredients": "320 g de riz à risotto\n400 g de champignons\n1 oignon\n1 litre de bouillon chaud\n10 cl de vin blanc\n50 g de parmesan\n30 g de beurre",
  "etapes": "Poêle les champignons à feu vif et réserve.\nFais suer l'oignon, nacre le riz 2 min et verse le vin.\nAjoute le bouillon louche par louche pendant 18 min.\nHors du feu, ajoute beurre, parmesan et champignons.",
  "astuce": "Repos 2 min à couvert avant de servir."
 },
 {
  "id": "chef-20",
  "saison": "Automne",
  "style": "Familiale",
  "categorie": "Entrée",
  "titre": "Velouté de potimarron et châtaignes",
  "personnes": "6",
  "preparation": "20",
  "cuisson": "30",
  "materiel": "Casserole et mixeur",
  "ingredients": "1 kg de potimarron\n200 g de châtaignes cuites\n1 oignon\n1 litre d'eau\n20 g de beurre",
  "etapes": "Fais suer l'oignon au beurre.\nAjoute le potimarron, les châtaignes et l'eau.\nCuis 25 min et mixe.",
  "astuce": "La peau du potimarron se mange : lave-la bien et garde-la."
 },
 {
  "id": "chef-21",
  "saison": "Automne",
  "style": "Chef",
  "categorie": "Plat",
  "titre": "Filet mignon, pommes et cidre",
  "personnes": "4",
  "preparation": "15",
  "cuisson": "35",
  "materiel": "Cocotte en fonte",
  "ingredients": "1 filet mignon de porc\n3 pommes\n25 cl de cidre brut\n10 cl de crème\n2 échalotes\n30 g de beurre",
  "etapes": "Colore la viande au beurre sur toutes les faces.\nAjoute échalotes et pommes, puis le cidre.\nCouvre et cuis 20 min à feu doux, jusqu'à 70 °C à cœur.\nLaisse reposer la viande, réduis le jus avec la crème.",
  "astuce": "Le repos garde le jus dans la viande et non sur la planche."
 },
 {
  "id": "chef-22",
  "saison": "Automne",
  "style": "Rapide",
  "categorie": "Plat",
  "titre": "Courge rôtie et pois chiches",
  "personnes": "4",
  "preparation": "10",
  "cuisson": "25",
  "materiel": "Air fryer",
  "ingredients": "600 g de butternut\n1 boîte de pois chiches\n1 cuillère à café de cumin\n2 cuillères à soupe d'huile d'olive\n100 g de yaourt grec",
  "etapes": "Mélange la courge en dés, les pois chiches égouttés, le cumin et l'huile.\nCuis à 190 °C pendant 22 min en secouant deux fois.\nSers avec le yaourt.",
  "astuce": "Sèche bien les pois chiches pour qu'ils croustillent."
 },
 {
  "id": "chef-23",
  "saison": "Automne",
  "style": "Familiale",
  "categorie": "Dessert",
  "titre": "Tarte aux figues et amandes",
  "personnes": "6",
  "preparation": "20",
  "cuisson": "35",
  "materiel": "Four",
  "ingredients": "1 pâte brisée\n80 g de poudre d'amandes\n60 g de beurre mou\n60 g de sucre\n1 œuf\n8 figues\n1 cuillère à soupe de miel",
  "etapes": "Mélange amandes, beurre, sucre et œuf.\nÉtale sur la pâte et dispose les figues.\nEnfourne 35 min à 180 °C.\nArrose de miel à la sortie.",
  "astuce": "La crème d'amandes boit le jus des fruits, le fond reste croustillant."
 },
 {
  "id": "chef-24",
  "saison": "Automne",
  "style": "Chef",
  "categorie": "Dessert",
  "titre": "Mousse chocolat, poivre et fleur de sel",
  "personnes": "6",
  "preparation": "20",
  "cuisson": "5",
  "materiel": "Fouet",
  "ingredients": "200 g de chocolat noir\n6 œufs extra-frais\n30 g de beurre\n20 g de sucre",
  "etapes": "Fais fondre le chocolat et le beurre doucement.\nAjoute les jaunes hors du feu.\nMonte les blancs avec le sucre et incorpore-les en soulevant.\nRéfrigère 3 h, poivre et sale au service.",
  "astuce": "Œufs crus : à consommer le jour même, et à éviter pour les personnes fragiles."
 }
];
let tri = { saison: null, style: '' };
async function fiches() {
  if (tri.saison === null) tri.saison = saison();
  const garde = new Set((await toutes()).map(r => r.id));
  const v = FICHES.filter(r => (!tri.saison || r.saison === tri.saison) && (!tri.style || r.style === tri.style));
  const options = (liste, choisi) => liste.map(x => `<option ${x === choisi ? 'selected' : ''}>${x}</option>`).join('');
  app.innerHTML = `${retour}<h2>Les fiches du Chef</h2>
  <label for="s">Saison</label><select id="s"><option value="">Toute l'année</option>${options(['Hiver', 'Printemps', 'Été', 'Automne'], tri.saison)}</select>
  <label for="y">Envie</label><select id="y"><option value="">Toutes</option>${options(['Rapide', 'Familiale', 'Chef'], tri.style)}</select>` +
    v.map(r => `<div class="note"><h3>${esc(r.titre)}</h3><p>${esc(r.style)} · ${esc(r.categorie)} · ${r.preparation} min de préparation · ${r.cuisson} min de cuisson</p><button data-id="${r.id}">${garde.has(r.id) ? 'Voir la recette' : 'Ajouter à mes recettes'}</button></div>`).join('');
  document.getElementById('s').onchange = e => { tri.saison = e.target.value; fiches(); };
  document.getElementById('y').onchange = e => { tri.style = e.target.value; fiches(); };
  app.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => {
    const { saison: _s, style: _y, ...r } = FICHES.find(x => x.id === b.dataset.id);
    if (!garde.has(r.id)) await sauver({ ...r, modifie: Date.now() });
    aller('#/voir/' + r.id);
  });
}

// ——— Cuisiner les restes ———
const RESTES = [
  ['Riz cuit', 'Galettes croustillantes : riz, œuf, fromage, poêlées 4 min par face.'],
  ['Pâtes', 'Gratin minute avec un reste de sauce et du fromage, 15 min à 200 °C.'],
  ['Légumes rôtis', 'Mixés avec du bouillon pour un velouté, ou dans une omelette.'],
  ['Poulet ou rôti', 'Effiloché en parmentier, en salade tiède ou dans des galettes roulées.'],
  ['Pain rassis', 'Pain perdu, croûtons à l\'ail ou chapelure maison.'],
  ['Purée', 'Croquettes dorées à l\'air fryer, 12 min à 190 °C.']
];
function restes() {
  app.innerHTML = `${retour}<h2>Cuisiner les restes</h2>
  <form><label for="r">Il me reste…</label><input id="r" placeholder="riz, poulet rôti, courgettes"><p><button class="plein grand">Que faire avec, Chef ?</button></p></form>` +
    RESTES.map(([n, i]) => `<div class="note"><h3>${esc(n)}</h3><p>${esc(i)}</p></div>`).join('') +
    '<p>Au frigo rapidement, et réchauffés bien à cœur. Le riz se mange dans les 24 heures, les autres plats dans les 2 à 3 jours. Au moindre doute, on jette.</p>';
  app.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const v = document.getElementById('r').value.trim();
    if (!v) return alert('Écris ce qu\'il te reste.');
    demander(`Chef, il me reste : ${v}. Propose-moi deux ou trois façons d'en faire un nouveau plat, et dis-moi les précautions de conservation.`);
  };
}

// ——— Le livre de Hilda ———
let choixLivre = null;
async function livre() {
  const liste = (await toutes()).sort((a, b) => CATS.indexOf(a.categorie) - CATS.indexOf(b.categorie) || a.titre.localeCompare(b.titre, 'fr'));
  if (choixLivre === null) choixLivre = new Set(liste.filter(r => r.favori).map(r => r.id));
  const pris = liste.filter(r => choixLivre.has(r.id));
  app.innerHTML = `<div class="ecran">${retour}<h2>Le livre de Hilda</h2><p class="note">Coche les recettes, puis crée le livre. Dans la fenêtre d'impression, choisis « Enregistrer au format PDF ».</p>
    ${liste.map(r => `<label><input type="checkbox" style="width:auto" data-id="${esc(r.id)}" ${choixLivre.has(r.id) ? 'checked' : ''}> ${esc(r.titre)}</label>`).join('') || '<p class="note">Ajoute d\'abord des recettes dans ton carnet.</p>'}
    <p><button class="plein grand" id="pdf" ${pris.length ? '' : 'disabled'}>Créer mon livre (${pris.length})</button></p></div>
  <div class="papier"><div class="couverture"><h1>Le livre de Hilda</h1><p class="sous">${pris.length} recette${pris.length > 1 ? 's' : ''} de ma cuisine</p></div>
    ${pris.map(r => `<article><h2>${esc(r.titre)}</h2>${r.photo ? `<img class="photo" src="${esc(r.photo)}" alt="">` : ''}<p>${esc([r.categorie, r.personnes && r.personnes + ' pers.'].filter(Boolean).join(' · '))}</p><h3>Ingrédients</h3><p class="texte">${esc(r.ingredients)}</p><h3>Étapes</h3><p class="texte">${esc(r.etapes)}</p>${r.astuce ? `<p class="texte"><i>Astuce : ${esc(r.astuce)}</i></p>` : ''}${r.note ? `<p class="texte"><i>${esc(r.note)}</i></p>` : ''}</article>`).join('')}</div>`;
  app.querySelectorAll('[data-id]').forEach(c => c.onchange = () => { c.checked ? choixLivre.add(c.dataset.id) : choixLivre.delete(c.dataset.id); const y = window.scrollY; livre().then(() => window.scrollTo(0, y)); });
  document.getElementById('pdf').onclick = () => window.print();
}
style.textContent += `.papier{display:none}@media print{.ecran,#minuteurs{display:none}.papier{display:block}body{background:#fff;font-size:13pt}.couverture{text-align:center;padding-top:35vh}article{break-before:page}article img{max-height:80mm;object-fit:cover}}`;

function aller(h) { if (location.hash === h) route(); else location.hash = h; }
function route() {
  const [, page = '', id] = location.hash.split('/');
  window.scrollTo(0, 0);
  taire();
  document.body.className = page === 'menus' && id === 'invites' ? 'nuit' : '';
  if (page === 'frigo') { dormir(); return frigo(); }
  if (page === 'menus') { dormir(); return menus(id); }
  if (page === 'inspirations') { dormir(); return inspirations(); }
  if (page === 'sante') { dormir(); return sante(); }
  if (page === 'fiches') { dormir(); return fiches(); }
  if (page === 'restes') { dormir(); return restes(); }
  if (page === 'livre') { dormir(); return livre(); }
  if (page === 'marche') { dormir(); return marche(); }
  if (page === 'cesoir') { dormir(); return cesoir(); }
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

style.textContent += `.hero.accueil{height:260px;object-fit:cover}.tuile{flex-direction:column;justify-content:flex-start;gap:0;padding:0;overflow:hidden}.tuile img{width:100%;height:130px;object-fit:cover}.tuile span{margin:auto;padding:12px}`;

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
