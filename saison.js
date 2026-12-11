/* Die Eismacher — Saison-Steuerung (Winterpause ↔ geöffnet) und saisonale Grüße
 *
 * EINZIGE Stelle für Eröffnungstermin und Öffnungszeiten. Nicht von Hand ändern, sondern:
 *
 *   node tools/saison-setzen.js eroeffnung 2027-03-13 13:00 19:00
 *   node tools/saison-setzen.js winterpause 2027-10-11
 *   node tools/saison-setzen.js status
 *
 * Das Skript trägt die Werte unten ein und zieht alle festen Texte nach (Schema-Markup,
 * Meta-Description, llms.txt, Sitemap). Danach committen und pushen. Ab dem Eröffnungstag
 * stellt sich die Website von allein um: Winterpause-Karte weg, Öffnungszeiten und
 * Live-Status da. Ab dem Winterpause-Datum geht es von allein zurück.
 *
 * Zustände (nach Datum des Besuchers):
 *   pause         kein Termin eingetragen, HTML bleibt wie es ist
 *   termin        Termin steht, liegt aber noch in der Zukunft: Winterpause + Ankündigung
 *   offen         Saison läuft: Öffnungszeiten + Live-Status
 *   pause_danach  nach dem eingetragenen Winterpause-Datum
 *
 * Im HTML:
 *   [data-saison-nur="offen|pause"]  ganze Blöcke, die nur in dem Zustand sichtbar sind
 *   [data-saison-text="schluessel"]  Texte, siehe texte() unten
 *   [data-saison-jahr]               Jahr der abgelaufenen Saison im Danke-Text
 *   [data-gruss], [data-gruss-zusatz], [data-wann]  Grüße in der Winterpause
 *
 * Testen: ?saison=2027-03-13 oder ?saison=2027-03-13T20:30 in der URL simuliert Datum/Uhrzeit. */
(function () {
  'use strict';

  // ---- Wird von tools/saison-setzen.js geschrieben ----
  var SAISON = {
    eroeffnung: '',           // erster Öffnungstag, JJJJ-MM-TT. Leer = Winterpause bleibt.
    open: '14:00',            // täglich von
    close: '18:00',           // täglich bis
    pauseAb: '',              // erster Tag der nächsten Winterpause, JJJJ-MM-TT
    pauseSeit: '2026-10-09'   // Beginn der laufenden bzw. letzten Winterpause
  };
  // -----------------------------------------------------

  var TAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  var ISO = /^\d{4}-\d{2}-\d{2}$/;

  function zwei(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + zwei(d.getMonth() + 1) + '-' + zwei(d.getDate()); }
  function datum(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function plusTage(s, n) { var d = datum(s); d.setDate(d.getDate() + n); return iso(d); }
  function jahr(s) { return +s.slice(0, 4); }
  function kurz(s) { var d = datum(s); return d.getDate() + '. ' + MONATE[d.getMonth()]; }            // 13. März
  function mittel(s) { return kurz(s) + ' ' + jahr(s); }                                              // 13. März 2027
  function lang(s) { return TAGE[datum(s).getDay()] + ', ' + mittel(s); }                             // Samstag, 13. März 2027
  function minuten(t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; }
  function zahl(t) { return t.replace(/^0/, '').replace(':00', '').replace(':', '.'); }               // 13 oder 13.30
  function uhr(t) { return zahl(t) + ' Uhr'; }

  function hatStart(c) { return ISO.test(c.eroeffnung); }
  function hatEnde(c) { return hatStart(c) && ISO.test(c.pauseAb) && c.pauseAb > c.eroeffnung; }

  function zustand(c, heute) {
    if (!hatStart(c)) return 'pause';
    if (heute < c.eroeffnung) return 'termin';
    if (hatEnde(c) && heute >= c.pauseAb) return 'pause_danach';
    return 'offen';
  }

  /* Alle saisonabhängigen Texte. mitJahr = true für die festen Texte im HTML, die das
   * Skript schreibt (die müssen auch Monate später noch stimmen, deshalb mit Jahreszahl). */
  function texte(c, z, mitJahr) {
    var spanne = zahl(c.open) + '–' + zahl(c.close) + ' Uhr';          // 13–19 Uhr
    var spanneLang = zahl(c.open) + ' bis ' + zahl(c.close) + ' Uhr';  // 13 bis 19 Uhr
    if (z === 'termin') {
      return {
        pill: 'Winterpause · ab ' + (mitJahr ? mittel(c.eroeffnung) : kurz(c.eroeffnung)) + ' wieder da',
        termin: 'Am ' + lang(c.eroeffnung) + ' geht es wieder los. Täglich ' + spanneLang + '.',
        ende: '',
        hinweis: 'Gerade sind wir in der Winterpause und ab ' + mittel(c.eroeffnung) + ' wieder für dich da, täglich ' + spanne + '.',
        faq: 'Gerade sind wir in der Winterpause. Am ' + lang(c.eroeffnung) + ' geht es wieder los, dann täglich von ' + spanneLang + '.',
        faqZusatz: '',
        meta: 'Ab ' + mittel(c.eroeffnung) + ' täglich ' + spanne + '.',
        llms: 'Winterpause. Wiedereröffnung am ' + lang(c.eroeffnung) + ', dann täglich ' + spanneLang + '.'
      };
    }
    if (z === 'offen') {
      var letzter = hatEnde(c) ? lang(plusTage(c.pauseAb, -1)) : '';
      var ende = letzter ? 'Letzter Tag vor der Winterpause: ' + letzter + '.' : '';
      return {
        pill: 'Täglich ' + spanne,
        termin: '',
        ende: ende,
        hinweis: 'Geöffnet ist täglich ' + spanne + '.' + (ende ? ' ' + ende : ''),
        faq: 'Täglich von ' + spanneLang + '.' + (ende ? ' ' + ende : ''),
        faqZusatz: 'Den aktuellen Status – geöffnet oder geschlossen – siehst du oben auf dieser Seite.',
        meta: 'Täglich ' + spanne + '.' + (hatEnde(c) ? ' Winterpause ab ' + mittel(c.pauseAb) + '.' : ''),
        llms: 'Täglich ' + spanneLang + '.' + (ende ? ' ' + ende + ' Danach Winterpause bis Frühjahr ' + (jahr(c.pauseAb) + 1) + '.' : '')
      };
    }
    if (z === 'pause_danach') {
      var fj = 'Frühjahr ' + (jahr(c.pauseAb) + 1);
      return {
        pill: 'Winterpause · bis ' + fj,
        termin: '',
        ende: '',
        hinweis: 'Gerade sind wir in der Winterpause und ab ' + fj + ' wieder für dich da.',
        faq: 'Gerade sind wir in der Winterpause. Im ' + fj + ' geht es weiter.',
        faqZusatz: '',
        meta: 'Winterpause, zurück im ' + fj + '.',
        llms: 'Winterpause seit ' + mittel(c.pauseAb) + ', Wiedereröffnung im ' + fj + '.'
      };
    }
    return null; // 'pause': nichts anfassen
  }

  /* Live-Status für die Pille im Kopf, nur im Zustand 'offen'. */
  function liveStatus(c, d) {
    var jetzt = d.getHours() * 60 + d.getMinutes();
    if (jetzt >= minuten(c.open) && jetzt < minuten(c.close)) return { offen: true, text: 'Jetzt geöffnet · bis ' + uhr(c.close) };
    if (jetzt < minuten(c.open)) return { offen: false, text: 'Geschlossen · öffnet ' + uhr(c.open) };
    if (hatEnde(c) && plusTage(iso(d), 1) >= c.pauseAb) return { offen: false, text: 'Geschlossen · ab morgen Winterpause' };
    return { offen: false, text: 'Geschlossen · öffnet morgen ' + uhr(c.open) };
  }

  // ---- Grüße in der Winterpause (wechseln nach Datum) ----
  var AN = 'Allen unseren Eisfreunden, Gästen und Nachbarn';
  var GRUESSE = {
    herbst:      { gruss: AN + ' eine ganz tolle Herbstzeit!', zusatz: 'Wir sehen uns nächste Saison.' },
    weihnachten: { gruss: AN + ' eine schöne Weihnachtszeit!', zusatz: 'Wir sehen uns nächste Saison.' },
    rutsch:      { gruss: AN + ' einen guten Rutsch und ein frohes neues Jahr!', zusatz: 'Wir sehen uns nächste Saison.' },
    neujahr:     { gruss: 'Frohes neues Jahr, liebe Eisfreunde, Gäste und Nachbarn!', zusatz: 'Wir sehen uns schon bald, nur noch ein paar Wochen.' },
    januar:      { gruss: 'Wir sehen uns schon bald!', zusatz: 'Nur noch ein paar Wochen, dann ist die Theke wieder voll.' },
    vorfreude:   { gruss: 'Jetzt geht’s bald wirklich los!', zusatz: 'Die Vorfreude auf die Eissaison steigt.' }
  };

  /*   1.8.–30.11.  Herbst            27.12.–31.12. Guter Rutsch     7.1.–31.1.  „Wir sehen uns schon bald“
   *   1.12.–26.12. Weihnachten       1.1.–6.1.     Neujahr          1.2.–31.7.  „Jetzt geht's bald wirklich los“ */
  function phase(d) {
    var md = (d.getMonth() + 1) * 100 + d.getDate();
    if (md >= 801 && md <= 1130) return 'herbst';
    if (md >= 1201 && md <= 1226) return 'weihnachten';
    if (md >= 1227) return 'rutsch';
    if (md <= 106) return 'neujahr';
    if (md <= 131) return 'januar';
    return 'vorfreude';
  }

  // ---- Ab hier nur Browser ----
  function alle(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  function anwenden(d) {
    var c = SAISON;
    var z = zustand(c, iso(d));

    // Grüße
    var g = GRUESSE[phase(d)];
    var nachJahreswechsel = d.getMonth() < 7; // Januar bis Juli
    alle('[data-gruss]', function (el) { el.textContent = g.gruss; });
    alle('[data-gruss-zusatz]', function (el) { el.textContent = g.zusatz; });
    alle('[data-wann]', function (el) { el.textContent = nachJahreswechsel ? 'schon bald' : 'nächstes Jahr'; });

    // Öffnungszeiten-Zeilen immer aus der Konfiguration
    alle('.hours-row .time', function (el) { el.textContent = zahl(c.open) + ' – ' + zahl(c.close) + ' Uhr'; });

    if (z === 'pause') return z;

    // Blöcke ein- und ausblenden
    alle('[data-saison-nur]', function (el) {
      el.hidden = (el.getAttribute('data-saison-nur') === 'offen') !== (z === 'offen');
    });

    // Texte
    var t = texte(c, z, false);
    alle('[data-saison-text]', function (el) {
      var k = el.getAttribute('data-saison-text');
      if (k === 'pill' || !(k in t)) return;
      el.textContent = t[k];
      if (k === 'termin' || k === 'ende' || k === 'faqZusatz') el.hidden = !t[k];
    });
    if (z === 'pause_danach') alle('[data-saison-jahr]', function (el) { el.textContent = jahr(c.pauseAb); });

    // Pille im Kopf
    var pill = document.getElementById('status');
    var text = document.getElementById('status-text');
    if (pill && text) {
      if (z === 'offen') {
        var s = liveStatus(c, d);
        pill.classList.remove('is-paused');
        pill.classList.toggle('is-open', s.offen);
        pill.setAttribute('href', '#oeffnungszeiten');
        text.textContent = s.text;
        var heute = document.querySelector('.hours-row[data-day="' + d.getDay() + '"]');
        if (heute) heute.classList.add('today');
      } else {
        text.textContent = t.pill;
      }
    }
    return z;
  }

  if (typeof module !== 'undefined' && module.exports) {
    // Für tools/saison-setzen.js (Node)
    module.exports = { SAISON: SAISON, zustand: zustand, texte: texte, liveStatus: liveStatus, hatStart: hatStart, hatEnde: hatEnde,
      iso: iso, plusTage: plusTage, jahr: jahr, mittel: mittel, lang: lang, zahl: zahl };
    return;
  }

  var test = /[?&]saison=(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(location.search);
  anwenden(test ? new Date(test[1] + 'T' + (test[2] || '12:00') + ':00') : new Date());
})();
