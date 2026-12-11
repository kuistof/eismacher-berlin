#!/usr/bin/env node
/* Die Eismacher — Eröffnungstermin, Öffnungszeiten und Winterpause eintragen.
 *
 *   node tools/saison-setzen.js eroeffnung 2027-03-13 13:00 19:00   erster Öffnungstag + tägliche Zeiten
 *   node tools/saison-setzen.js zeiten 13:00 20:00                  nur die Zeiten ändern (z. B. Sommerzeiten)
 *   node tools/saison-setzen.js winterpause 2027-10-11              erster geschlossener Tag
 *   node tools/saison-setzen.js status                              zeigt, was eingetragen ist
 *
 * Trägt die Werte in /saison.js ein und zieht alle festen Texte nach: Schema-Markup
 * (openingHoursSpecification, FAQ), Meta-Description, Texte für Besucher ohne JavaScript,
 * llms.txt und sitemap.xml. Die sichtbare Umschaltung am Stichtag macht /saison.js im Browser.
 * Danach: committen und pushen (Push = Deploy). Es wird nichts automatisch veröffentlicht.
 *
 * Zum Testen: --heute=JJJJ-MM-TT rechnet mit einem anderen „heute“.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'saison.js'));
const SEITEN = ['index.html', 'eisdiele-kreuzberg/index.html'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
const WOCHE = '["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]';

function stop(msg) { console.error('\nAbbruch: ' + msg + '\n'); process.exit(1); }

function pruefeDatum(s, name) {
  if (!ISO.test(s || '')) stop(name + ' bitte als JJJJ-MM-TT angeben, z. B. 2027-03-13.');
  const d = new Date(s + 'T12:00:00');
  if (isNaN(d) || S.iso(d) !== s) stop(name + ' „' + s + '“ ist kein gültiges Datum.');
}
function pruefeZeiten(o, c) {
  if (!ZEIT.test(o || '') || !ZEIT.test(c || '')) stop('Zeiten bitte als HH:MM angeben, z. B. 13:00 19:00.');
  if (o >= c) stop('Die Öffnungszeit muss vor der Schließzeit liegen.');
}

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const heuteArg = (process.argv.find(a => a.startsWith('--heute=')) || '').slice(8);
const heute = heuteArg || S.iso(new Date());
if (heuteArg) pruefeDatum(heuteArg, '--heute');

const cfg = Object.assign({}, S.SAISON);
const befehl = args[0];

function zeigeStatus(c) {
  const z = S.zustand(c, heute);
  console.log('\nEingetragen in saison.js:');
  console.log('  Eröffnung:    ' + (c.eroeffnung ? S.lang(c.eroeffnung) : '(kein Termin)'));
  console.log('  Zeiten:       täglich ' + c.open + '–' + c.close);
  console.log('  Winterpause:  ' + (S.hatEnde(c) ? 'ab ' + S.lang(c.pauseAb) : '(kein Datum)'));
  console.log('\nStand am ' + S.lang(heute) + ': ' + {
    pause: 'Winterpause, kein Termin eingetragen. Die Seite bleibt, wie sie ist.',
    termin: 'Winterpause mit Ankündigung. Am ' + S.lang(c.eroeffnung || heute) + ' schaltet die Seite von allein auf „geöffnet“.',
    offen: 'Geöffnet, Öffnungszeiten und Live-Status sichtbar.' + (S.hatEnde(c) ? ' Am ' + S.lang(c.pauseAb) + ' schaltet die Seite von allein auf Winterpause.' : ' Kein Winterpause-Datum eingetragen.'),
    pause_danach: 'Winterpause (seit ' + S.lang(c.pauseAb || heute) + ').'
  }[z]);
  if (z === 'pause' && heute.slice(5) >= '02-15' && heute.slice(5) <= '06-30') {
    console.log('\nAchtung: Es ist Frühjahr und noch kein Eröffnungstermin eingetragen.');
  }
  console.log('');
  return z;
}

if (!befehl || befehl === 'status') { zeigeStatus(cfg); process.exit(0); }

if (befehl === 'eroeffnung') {
  pruefeDatum(args[1], 'Der Eröffnungstag');
  if (args[2] || args[3]) { pruefeZeiten(args[2], args[3]); cfg.open = args[2]; cfg.close = args[3]; }
  // Neue Saison: das alte Winterpause-Datum wird zum Beginn der abgelaufenen Pause.
  if (S.hatEnde(cfg) && args[1] >= cfg.pauseAb) { cfg.pauseSeit = cfg.pauseAb; cfg.pauseAb = ''; }
  cfg.eroeffnung = args[1];
} else if (befehl === 'zeiten') {
  pruefeZeiten(args[1], args[2]); cfg.open = args[1]; cfg.close = args[2];
  if (!S.hatStart(cfg)) stop('Es ist noch kein Eröffnungstermin eingetragen. Bitte „eroeffnung“ mit Datum und Zeiten verwenden.');
} else if (befehl === 'winterpause') {
  pruefeDatum(args[1], 'Der erste Tag der Winterpause');
  if (!S.hatStart(cfg)) stop('Es ist kein Eröffnungstermin eingetragen, die Seite steht bereits auf Winterpause.');
  if (args[1] <= cfg.eroeffnung) stop('Die Winterpause muss nach dem Eröffnungstag (' + cfg.eroeffnung + ') beginnen.');
  cfg.pauseAb = args[1];
} else {
  stop('Unbekannter Befehl „' + befehl + '“. Möglich: eroeffnung, zeiten, winterpause, status.');
}

// ---------- Alles im Speicher umbauen, erst am Ende schreiben ----------
const z = S.zustand(cfg, heute);
const t = S.texte(cfg, z, true);
const neu = {};
const lies = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function ersetze(text, re, ersatz, was, datei, erwartet) {
  const n = (text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) || []).length;
  if (erwartet === undefined ? n < 1 : n !== erwartet) stop('In ' + datei + ' nicht gefunden: ' + was + ' (' + n + ' Treffer). Nichts wurde geändert.');
  return text.replace(re, ersatz);
}
const html = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function setzeHidden(tag, verstecken) {
  tag = tag.replace(/\s+hidden(?=[\s>])/, '');
  return verstecken ? tag.replace(/>$/, ' hidden>') : tag;
}

// saison.js
let js = lies('saison.js');
['eroeffnung', 'open', 'close', 'pauseAb', 'pauseSeit'].forEach(k => {
  js = ersetze(js, new RegExp("(\\n    " + k + ":\\s*')[^']*(')"), '$1' + cfg[k] + '$2', 'Konfigurationswert ' + k, 'saison.js', 1);
});
neu['saison.js'] = js;

// Schema-Markup: Zeiträume mit Datum, damit es ohne weiteres Zutun stimmt
function block(von, bis, offen) {
  const z = ['      "@type": "OpeningHoursSpecification"'];
  if (!offen) z.push('      "description": "Winterpause"');
  z.push('      "dayOfWeek": ' + WOCHE, '      "opens": "' + (offen ? cfg.open : '00:00') + '"', '      "closes": "' + (offen ? cfg.close : '00:00') + '"', '      "validFrom": "' + von + '"');
  if (bis) z.push('      "validThrough": "' + bis + '"');
  return { bis: bis, text: '    {\n' + z.join(',\n') + '\n    }' };
}
const bloecke = [];
if (ISO.test(cfg.pauseSeit) && cfg.pauseSeit < cfg.eroeffnung) bloecke.push(block(cfg.pauseSeit, S.plusTage(cfg.eroeffnung, -1), false));
bloecke.push(block(cfg.eroeffnung, S.hatEnde(cfg) ? S.plusTage(cfg.pauseAb, -1) : '', true));
if (S.hatEnde(cfg)) bloecke.push(block(cfg.pauseAb, (S.jahr(cfg.pauseAb) + 1) + '-02-28', false));
const schema = '"openingHoursSpecification": [\n' + bloecke.filter(b => !b.bis || b.bis >= heute).map(b => b.text).join(',\n') + '\n  ]';

const META = {
  'index.html': 'Entdecke Die Eismacher in Berlin-Kreuzberg: hausgemachtes Eis, Ube und wechselnde Sorten seit 2010. Körtestraße 10 am Südstern. ' + t.meta,
  'eisdiele-kreuzberg/index.html': 'Die Eismacher: deine Eisdiele in Berlin-Kreuzberg, Körtestraße 10 am Südstern (U7). Hausgemachtes Eis. ' + t.meta + ' Anfahrt und häufige Fragen.'
};
const saisonJahr = S.jahr(S.hatEnde(cfg) ? cfg.pauseAb : cfg.pauseSeit);

SEITEN.forEach(f => {
  let s = lies(f);
  // Blöcke, die nur in einem Zustand sichtbar sind
  s = ersetze(s, /<[a-z0-9]+\b[^>]*\bdata-saison-nur="(offen|pause)"[^>]*>/g,
    (tag, nur) => setzeHidden(tag, (nur === 'offen') !== (z === 'offen')), 'Blöcke mit data-saison-nur', f);
  // Texte
  s = ersetze(s, /(<([a-z0-9]+)\b[^>]*\bdata-saison-text="([a-zA-Z]+)"[^>]*>)([^<]*)(<\/\2>)/g, (m, auf, tagName, k, alt, zu) => {
    if (!(k in t)) return m;
    const leerbar = k === 'termin' || k === 'ende' || k === 'faqZusatz';
    return (leerbar ? setzeHidden(auf, !t[k]) : auf) + html(t[k]) + zu;
  }, 'Texte mit data-saison-text', f);
  s = ersetze(s, /(<span class="time">)[^<]*(<\/span>)/g, '$1' + S.zahl(cfg.open) + ' – ' + S.zahl(cfg.close) + ' Uhr$2', 'Öffnungszeiten-Zeilen', f, 7);
  s = ersetze(s, /(<span data-saison-jahr>)\d{4}(<\/span>)/g, '$1' + saisonJahr + '$2', 'Saisonjahr', f, 1);
  s = ersetze(s, /(<meta name="description" content=")[^"]*(")/, '$1' + html(META[f]) + '$2', 'Meta-Description', f, 1);
  s = ersetze(s, /"openingHoursSpecification": \[[\s\S]*?\n  \]/, schema, 'openingHoursSpecification', f, 1);
  if (f.startsWith('eisdiele-kreuzberg')) {
    s = ersetze(s, /("name": "Wann hat Die Eismacher geöffnet\?", "acceptedAnswer": \{ "@type": "Answer", "text": )"[^"]*"/,
      (m, vor) => vor + JSON.stringify(t.faq), 'FAQ-Antwort im Schema-Markup', f, 1);
  }
  // Jedes Schema-Markup muss gültiges JSON bleiben
  (s.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || []).forEach(b => {
    try { JSON.parse(b.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')); }
    catch (e) { stop('Schema-Markup in ' + f + ' wäre ungültig (' + e.message + '). Nichts wurde geändert.'); }
  });
  neu[f] = s;
});

// llms.txt
let llms = lies('llms.txt');
const liste = z === 'offen' ? '' : ' Saisonstart-Liste mit Gratis-Kugel: https://eismacher-berlin.de/#saisonstart';
llms = ersetze(llms, /^- Öffnungszeiten:.*$/m, '- Öffnungszeiten: ' + t.llms + liste, 'Zeile Öffnungszeiten', 'llms.txt', 1);
llms = ersetze(llms, /^- Wann ist geöffnet\?.*$/m, '- Wann ist geöffnet? ' + t.llms, 'Zeile „Wann ist geöffnet?“', 'llms.txt', 1);
neu['llms.txt'] = llms;

// sitemap.xml
neu['sitemap.xml'] = ersetze(lies('sitemap.xml'), /<lastmod>[^<]*<\/lastmod>/g, '<lastmod>' + heute + '</lastmod>', 'lastmod', 'sitemap.xml');

const geaendert = Object.keys(neu).filter(f => neu[f] !== lies(f));
geaendert.forEach(f => fs.writeFileSync(path.join(ROOT, f), neu[f]));

zeigeStatus(cfg);
console.log(geaendert.length ? 'Geändert: ' + geaendert.join(', ') : 'Keine Datei geändert, alles war schon so eingetragen.');
console.log('\nNoch zu tun:');
console.log('  1. Prüfen:  git diff   (Vorschau im Browser: ?saison=' + (z === 'termin' ? cfg.eroeffnung : heute) + ' an die URL hängen)');
console.log('  2. Live nehmen:  git add ' + geaendert.join(' ') + ' && git commit -m "Saison: Termin und Zeiten" && git push');
console.log('  3. Google-Unternehmensprofil (Google Maps) auf dieselben Zeiten stellen. Das geht nicht automatisch.');
if (befehl === 'eroeffnung') console.log('  4. Eröffnungsmail an die Saisonstart-Liste: docs/saisonstart-liste/ANLEITUNG.md, Abschnitt 5.');
console.log('');
