# Product

<!-- impeccable:product-schema 1 -->

Scritto il 2026-12-23 dai fatti del progetto e dalle parole di William, senza intervista. Le righe con «(dedotto)» non sono state confermate da lui.

## Platform

web

## Users

Un gruppo di amici che deve scegliere un film per la serata. Usano quasi sempre il telefono, la sera, in italiano. Uno apre la stanza; gli altri arrivano da un link nella chat del gruppo.

- Chi arriva dal link non conosce l'app e non ha voglia di impararla (dedotto).
- Votano con una mano sola, spesso mentre parlano con gli altri (dedotto).

## Product Purpose

Far uscire un film da un gruppo che non sa scegliere. Riesce quando in pochi minuti (dedotto) tutti sanno che cosa si guarda.

## Positioning

Il voto è segreto: nessuno vede mai chi ha detto no. Il match scatta appena la maggioranza della sala è d'accordo, senza aspettare gli altri, ma servono almeno due persone; se il mazzo finisce senza match, decide uno spareggio.

## Operating Context

1. Si apre una stanza, con filtri facoltativi (genere o mood, anni, piattaforme, soglia).
2. Si manda il link al gruppo.
3. Gli altri scrivono solo il nome ed entrano.
4. Tutti votano sì o no sugli stessi 20 film, con un veto e un «riavvolgi».
5. Al match si spengono le luci a tutta la sala, anche a chi non ha votato per ultimo, e il film resta sullo schermo, con la piattaforma su cui si vede. «Guardiamo questo» lo conferma per tutti.
6. A fine mazzo: riepilogo, oppure spareggio se nessun film ha vinto.

## Capabilities and Constraints

- HTML, CSS e JavaScript senza framework; stanza su Cloudflare Worker e Durable Object.
- Schede dei film da TMDB, disponibilità in streaming da JustWatch: i crediti sono obbligatori.
- Nessun account. La cronologia resta sul dispositivo.
- Non si toccano senza una richiesta di William: regole di voto, numero di film, spareggio, filtro piattaforme, Worker.
- Parole del prodotto: sala, stanza, match, in programma, spareggio, veto, riavvolgi, serata.

## Brand Commitments

- Nome: CineQuorum.
- **La sala è l'identità, e William la ama:** schermo chiaro, poltrone rosse, omini, buio al match, sipario nella sigla, biglietto della serata. Si rifinisce, non si sostituisce.
- La locandina è la protagonista di ogni schermata con un film.
- Home calma: poche parole, una schermata sola.
- No a fondi quasi neri, caratteri con grazie in corsivo, pannelli laterali, oggetti di scena nella sala.

## Evidence on Hand

- Locandine, trame e voti veri da TMDB.
- Non esistono recensioni, numeri d'uso o testimonianze: non vanno inventati.

## Product Principles

1. Chi vota dal telefono viene prima di tutto il resto.
2. Una schermata, una cosa da fare.
3. Il segreto del voto si rispetta anche nei dettagli: mai far capire chi ha votato cosa.
4. L'atmosfera sta nella luce e nelle persone, non negli ornamenti.
5. Quando qualcosa va storto si dice che cosa è successo e che cosa fare.

## Accessibility & Inclusion

Contrasto WCAG AA, uso completo da tastiera, movimento ridotto rispettato, bersagli al tocco di almeno 44 px.
