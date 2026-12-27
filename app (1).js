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
    <a class="btn" href="#/bientot">Je cuisine</a><a class="btn" href="#/bientot">Mon frigo</a>
    <a class="btn" href="#/recettes">Mes recettes</a><a class="btn" href="#/bientot">Mes menus</a>
    <a class="btn" href="#/bientot">Mes inspirations</a><a class="btn" href="#/bientot">Santé et plaisir</a>
  </div>
  <div class="defi"><h2>Le défi du Chef</h2><p>Et si tu tentais un beurre noisette au miso ?</p></div>`;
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
    const blob = new Blob([JSON.stringify({ app: 'cuisine-hilda', version: 1, recettes: await toutes() })], { type: 'application/json' });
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
      alert(n + ' recette(s) récupérée(s).');
      aller('#/recettes');
    } catch (err) { alert('Ce fichier n\'est pas une sauvegarde lisible.'); }
  };
}

function aller(h) { if (location.hash === h) route(); else location.hash = h; }
function route() {
  const [, page = '', id] = location.hash.split('/');
  window.scrollTo(0, 0);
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
