#!/usr/bin/env python3
"""Liest die Layher Steigtechnik-Preisliste (Fahrgerüste, Seiten 34-121) aus und ergänzt lib/data/layher-katalog.json
um die Liste 'layher-fahrgeruest'. Bereits vorhandene Einträge dieser Liste werden ersetzt, alle anderen Layher-Listen bleiben unberührt.

Aufruf:  python3 scripts/layher-fahrgeruest-lesen.py <DE_Preisliste_Steigtechnik_2025.pdf> [lib/data/layher-katalog.json]
Voraussetzung: pdftotext (poppler). Das PDF selbst gehört nicht ins Repo.

Gelesen werden nur Zeilen mit Art.-Nr. (NNNN.NNN) UND Listenpreis. Zwei Seitenarten:
  - Teilelisten je Gerüsttyp (Seiten 38-109): Bezeichnung, Art.-Nr., Listenpreis, danach Stückzahlen je Gerüsttyp (kein Gewicht)
  - Einzel- und Ausbauteile / Ersatzteile (Seiten 110-121): Pos., Bezeichnung, Maße, Gewicht [kg], Art.-Nr., Listenpreis
Kommt eine Art.-Nr. auf beiden Seitenarten vor, gilt die Bezeichnung der Teileliste; Gewicht und Bereich kommen aus den Einzel- und Ausbauteilen.
Die Preisliste nennt die Gewichte als Richtwerte (ca.).
"""
import hashlib, json, re, subprocess, sys, tempfile, os

ART = re.compile(r'(\d{4}\.\d{3})(?:\s+([A-Za-z]))?\s+(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)')
TXT = re.compile(r'[A-Za-zÄÖÜäöüß]{3}')
ZAHL = re.compile(r'\d+(?:,\d+)?')
LISTE = 'layher-fahrgeruest'
ERSTE, LETZTE = 34, 121

# Inhaltsverzeichnis (Seitenzahl = gedruckte Seite = PDF-Seite)
TOC = [(34, 'Fahrgerüste'), (36, 'Layher Fahrgerüste im Überblick'), (38, 'Sicherheitsaufbau P2'), (42, 'SoloTower'), (48, 'Zifa'),
       (56, 'Zifa 150'), (58, 'Uni Leicht'), (70, 'Uni Kompakt'), (80, 'Uni Standard'), (92, 'Uni Breit'), (102, 'Uni Komfort'),
       (106, 'Staro Rollbock'), (108, 'Konsolbelagflächen'), (110, 'Räder und Rollen'), (112, 'Einzel- und Ausbauteile für Fahrgerüste'),
       (121, 'Ersatzteile für Fahrgerüste')]
EINZEL = (110, 121)

def num(s):
    return float(s.replace('.', '').replace(',', '.'))

def gruppe(seite):
    g = ''
    for s, n in TOC:
        if seite >= s:
            g = n
    return g

def lesen(txt_pfad):
    seiten = open(txt_pfad, encoding='utf-8').read().split('\f')
    teile = {}   # Art.-Nr. -> Eintrag aus Teilelisten
    einzel = {}  # Art.-Nr. -> Eintrag aus Einzel-/Ersatzteilen
    for pi, pg in enumerate(seiten):
        s = pi + 1
        if s < ERSTE or s > LETZTE:
            continue
        modus_einzel = EINZEL[0] <= s <= EINZEL[1]
        name_vorher = ''
        for l in pg.split('\n'):
            m = ART.search(l)
            if not m:
                continue
            links = l[:m.start()]
            cols = [c.strip() for c in re.split(r'\s{2,}', links.strip()) if c.strip()]
            nr, preis = m.group(1), num(m.group(3))
            if not modus_einzel:
                name = cols[0] if cols and TXT.search(cols[0]) else ''
                if not name:
                    continue
                teile.setdefault(nr, dict(n=nr, l=LISTE, g=gruppe(s), u=name[:90], a={}, p=preis, seite=s))
                continue
            # Einzel- und Ausbauteile: [Pos.] [Bezeichnung] [Maße] Gewicht
            gew = None
            if cols and re.fullmatch(r'\d+(?:,\d+)?', cols[-1]):
                gew = num(cols.pop())
            if cols and re.fullmatch(r'\d{1,3}', cols[0]) and len(cols) > 1 and TXT.search(cols[1]):
                cols.pop(0)  # Pos.
            name = ''
            masse = ''
            for c in cols:
                if TXT.search(c) and not name and not re.fullmatch(r'(?:SW|D=)[\d,\s]*', c) and not re.fullmatch(r'[A-Za-z]', c):
                    name = c
                elif not masse and (re.search(r'\d', c)):
                    masse = c
            if name:
                name_vorher = name
                u = name
            else:
                u = name_vorher
            if not u:
                continue
            if not name and masse:
                u = f'{name_vorher} {masse}'
            elif name and masse and ('x' in masse or '–' in masse or re.fullmatch(r'\d+(?:,\d+)?', masse)):
                u = f'{name} {masse}'
            a = {}
            if gew and gew > 0:
                a['Gewicht (kg)'] = gew
            einzel.setdefault(nr, dict(n=nr, l=LISTE, g=gruppe(s), u=u[:90], a=a, p=preis, seite=s))
    ergebnis = dict(teile)
    for nr, e in einzel.items():
        if nr in teile:
            e = dict(e, u=teile[nr]['u'])  # die Bezeichnung der Teileliste ist genauer (z. B. 'Diagonale 2,85 m' statt Länge)
        ergebnis[nr] = e
    return list(ergebnis.values())

def seiten_je_artikel(txt_pfad):
    """Art.-Nr. -> sortierte Liste der Seiten, auf denen sie mit Listenpreis steht (für lib/data/katalog-quellen.json)."""
    erg = {}
    for pi, pg in enumerate(open(txt_pfad, encoding='utf-8').read().split('\f')):
        s = pi + 1
        if ERSTE <= s <= LETZTE:
            for l in pg.split('\n'):
                m = ART.search(l)
                if m:
                    erg.setdefault(m.group(1), set()).add(s)
    return {k: sorted(v) for k, v in erg.items()}

def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    pdf = sys.argv[1]
    ziel = sys.argv[2] if len(sys.argv) > 2 else 'lib/data/layher-katalog.json'
    with tempfile.TemporaryDirectory() as t:
        txt = os.path.join(t, 's.txt')
        subprocess.run(['pdftotext', '-layout', pdf, txt], check=True)
        neu = lesen(txt)
        seiten = seiten_je_artikel(txt)
        n_seiten = len(open(txt, encoding='utf-8').read().split('\f')) - 1
    sha = hashlib.sha256(open(pdf, 'rb').read()).hexdigest()
    for e in neu:
        e.pop('seite', None)
    bestand = json.load(open(ziel, encoding='utf-8'))
    bestand = [x for x in bestand if x.get('l') != LISTE]
    bestand.extend(sorted(neu, key=lambda x: x['n']))
    with open(ziel, 'w', encoding='utf-8') as f:
        json.dump(bestand, f, ensure_ascii=False, separators=(',', ':'))
    quellen_pfad = os.path.join(os.path.dirname(ziel), 'katalog-quellen.json')
    q = json.load(open(quellen_pfad, encoding='utf-8'))
    q['dokumente'][LISTE] = {'datei': os.path.basename(pdf), 'sha256': sha, 'seiten': n_seiten}
    q['artikel'] = {k: v for k, v in q['artikel'].items() if not k.startswith(LISTE + '|')}
    for e in neu:
        sl = seiten.get(e['n'], [])
        q['artikel'][f"{LISTE}|{e['n']}"] = {'s': sl, 'z': 'e' if len(sl) == 1 else 'm'}
    with open(quellen_pfad, 'w', encoding='utf-8') as f:
        json.dump(q, f, ensure_ascii=False, separators=(',', ':'))
    mit_gewicht = sum(1 for e in neu if e['a'].get('Gewicht (kg)'))
    print(f'{len(neu)} Artikel in {LISTE} ({mit_gewicht} mit Gewicht), Datei gesamt {len(bestand)} Artikel')

if __name__ == '__main__':
    main()
