---
name: CineQuorum
description: Una sala di cinema illuminata, in cui gli amici sono seduti e il film è l'unica cosa accesa.
colors:
  notte: "#1A2030"
  soffitto: "#2B3552"
  pavimento: "#141926"
  pannello: "#232B3F"
  pannello-chiaro: "#2C3650"
  avorio: "#F3EEE4"
  tenue: "#A9B0C2"
  inchiostro: "#141926"
  inchiostro-tenue: "#535A6E"
  ambra: "#F2C078"
  ambra-chiara: "#F6CD92"
  velluto: "#C2473D"
  velluto-scuro: "#8E2F2A"
typography:
  display:
    fontFamily: "Jost, Futura, Century Gothic, system-ui, sans-serif"
    fontSize: "clamp(40px, 11vw, 76px)"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Jost, Futura, Century Gothic, system-ui, sans-serif"
    fontSize: "clamp(34px, 8vw, 52px)"
    fontWeight: 300
    lineHeight: 1.04
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Jost, Futura, Century Gothic, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.1
  body:
    fontFamily: "Jost, Futura, Century Gothic, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Jost, Futura, Century Gothic, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.35
rounded:
  schermo: "8px"
  biglietto: "10px"
  campo: "12px"
  pannello: "14px"
  pieno: "999px"
spacing:
  stretto: "8px"
  vicino: "12px"
  bordo: "16px"
  gruppo: "30px"
components:
  button-primary:
    backgroundColor: "{colors.ambra}"
    textColor: "{colors.inchiostro}"
    rounded: "{rounded.pieno}"
    height: "52px"
    padding: "0 26px"
  button-primary-hover:
    backgroundColor: "{colors.ambra-chiara}"
  button-secondary:
    backgroundColor: "{colors.pannello}"
    textColor: "{colors.avorio}"
    rounded: "{rounded.pieno}"
    height: "52px"
  chip:
    backgroundColor: "{colors.pannello}"
    textColor: "{colors.avorio}"
    rounded: "{rounded.pieno}"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.pannello-chiaro}"
    textColor: "{colors.avorio}"
  field:
    backgroundColor: "{colors.pavimento}"
    textColor: "{colors.avorio}"
    rounded: "{rounded.campo}"
    height: "52px"
  schermo:
    backgroundColor: "{colors.avorio}"
    textColor: "{colors.inchiostro}"
    rounded: "{rounded.schermo}"
  biglietto:
    backgroundColor: "{colors.avorio}"
    textColor: "{colors.inchiostro}"
    rounded: "{rounded.biglietto}"
---

# Design System: CineQuorum

## Overview

**Creative North Star: «La sala prima del film»**

Siamo seduti in sala con le luci ancora accese. Davanti c'è uno schermo chiaro, sotto una fila di poltrone rosse con gli amici dentro. Le pareti sono blu notte e l'unica luce calda è l'ambra di ciò che si può premere. Quando la sala è d'accordo, le luci si spengono e resta acceso solo il film.

La sala è leggera: niente scenografia. Il cinema si evoca con la luce, le persone e lo schermo. Il sipario compare soltanto nella sigla.

**Caratteristiche:**
- lo schermo è sempre la cosa più chiara;
- le persone sono poltrone, mai cerchi con le iniziali;
- la locandina è intera, in formato 2:3;
- un solo carattere, leggero quando è grande.

## Colors

Blu notte per la stanza, avorio per ciò che si guarda, ambra per ciò che si preme, rosso per dove ci si siede.

### Primary
- **Ambra di sala** (#F2C078): azione principale (piena), scelta attiva (solo bordo), contorno del fuoco.

### Secondary
- **Velluto** (#C2473D) e **Velluto in ombra** (#8E2F2A): solo poltrone e sipario.

### Neutral
- **Soffitto, Notte, Pavimento** (#2B3552, #1A2030, #141926): le pareti, sfumate dall'alto in basso.
- **Pannello** (#232B3F) e **Pannello chiaro** (#2C3650): comandi secondari.
- **Avorio** (#F3EEE4): schermo, biglietto e testo sulle pareti.
- **Tenue** (#A9B0C2): testo secondario sulle pareti.
- **Inchiostro** (#141926) e **Inchiostro tenue** (#535A6E): testo sullo schermo e sul biglietto.

**La regola dello schermo.** L'avorio come superficie vale solo per lo schermo e per il biglietto.

**La regola dell'ambra piena.** Un solo elemento pieno d'ambra per schermata: il prossimo passo. Ciò che è scelto ha soltanto il bordo.

**La regola del velluto.** Il rosso non segnala errori e non colora pulsanti: è la poltrona.

## Typography

**Carattere:** Jost, con Futura e Century Gothic di riserva. Geometrico, da titoli di testa.

- **Display** (300, clamp 40–76 px, 1): la frase della home.
- **Headline** (300, clamp 34–52 px, 1.04): il titolo di una schermata.
- **Title** (500, da 20 px in su, 1.1): titolo di un film, a qualunque grandezza.
- **Body** (400, 16–17 px, 1.5): testo, al massimo 46 caratteri per riga.
- **Label** (400, 13–15 px): nomi sotto le poltrone, dati del film.

**La regola dei due pesi.** Leggero (300) per le frasi grandi, medio (500) per i titoli dei film, i titoli piccoli e i comandi. Così il film si distingue da quello che dice l'app. Niente corsivo, niente maiuscoletto.

## Layout

Telefono prima di tutto: margini di 16 px, una colonna. In sala l'altezza è bloccata a quella dello schermo e l'ordine è fisso: schermo, fila, comandi. Lo schermo prende lo spazio che resta. Vale in ogni stato: voto, attesa, match, fine del mazzo. Il messaggio sta sullo schermo acceso, i comandi sotto la fila, sempre alla stessa altezza. Moduli e pagine hanno una colonna di 640 px al massimo; il contenitore è di 1120 px. Da 900 px in su la home va su due colonne e i comandi di voto restano larghi 460 px.

## Elevation & Depth

La profondità è luce, non ombra: più una cosa è chiara, più è vicina. L'unica ombra è l'alone dello schermo della home (`0 24px 80px rgb(243 238 228 / 0.14)`). Le luci di sala sono un velo (#0A0D15 al 90%) che scende in 2,2 s al match e risale in 0,8 s. Scende per tutta la sala, ma aspetta chi ha un dito sullo schermo; i pulsanti del match rispondono solo quando si vedono del tutto.

## Shapes

Schermo quasi squadrato (8 px), poltrone tonde sopra e dritte sotto (16/16/6/6), comandi a pillola, biglietto con due tacche e una linea tratteggiata.

## Components

### Pulsanti
Pillola, 52 px. Ambra per l'azione della schermata, blu per la seconda, testo sottolineato per il resto. Alla pressione scendono a 0,97. Il fuoco è un contorno ambra di 2 px, staccato di 3 px.

### Poltrone e omini
Una poltrona per persona, un omino seduto, il nome sotto, «Tu» in evidenza. Il nome decide l'aspetto dell'omino: la stessa persona ha la stessa faccia su ogni telefono. Chi arriva si siede; chi c'è già non si muove. Il posto tratteggiato in ambra è l'invito.

### Card del film
Locandina intera e, sotto, una fascia avorio con titolo, genere e anno. Voto in alto a sinistra, trama a richiesta in alto a destra. Si trascina a destra per il sì e a sinistra per il no. La trama sale dalla fascia e lascia vedere la locandina.

### Biglietto
La lista dei film che hanno vinto, in sala e nel riepilogo. Il primo film è in grande. È anche l'unico posto dove si legge il codice della stanza. Ogni film dice dove si vede; «Guardiamo questo» è un pulsante a contorno d'inchiostro, che sparisce quando la serata è confermata. Se le righe si spostano, i pulsanti si attenuano e non rispondono per un secondo. Vale anche per i pulsanti di fine mazzo e per il riepilogo aperto da un altro: nascono dove un attimo prima si toccava altro.

### Avvisi
Fascia ambra: problema di rete, esito di un gesto. In sala sta sopra i comandi, mai sulla locandina.

## Do's and Don'ts

### Do:
- **Do** tenere lo schermo come punto più chiaro di ogni schermata di sala.
- **Do** mostrare la locandina ovunque ci sia un film.
- **Do** usare la luce per i momenti importanti: spegnimento lento, riaccensione rapida.
- **Do** tenere i bersagli al tocco ad almeno 44 px.

### Don't:
- **Don't** usare fondi quasi neri, tranne che a luci spente.
- **Don't** aggiungere oggetti di scena alla sala: sipari, lampadine, applique.
- **Don't** usare caratteri con grazie in corsivo.
- **Don't** aggiungere pannelli laterali.
- **Don't** mostrare chi ha votato, o che cosa.
- **Don't** scrivere che la serata è finita se qualcuno sta ancora votando.
