// Un TMDB finto per i test nel browser: `discover/movie` con sei film sempre uguali.
// Con tutti e cinque i generi insieme non trova niente, come succede con filtri troppo stretti.
const http = require("node:http");

const TITOLI = ["Alien", "Il Grande Lebowski", "Whiplash", "Coco", "Kill Bill", "Harry Potter e i doni della morte - Parte 1"];
const GENERI = [878, 35, 18, 16, 28, 12]; // 12 (avventura) non è tra i nostri generi

const film = TITOLI.map((title, i) => ({
  id: 300 + i,
  title,
  overview: "Una trama abbastanza lunga da non stare in tre righe sulla card. ".repeat(6),
  poster_path: null,
  release_date: "2001-01-01",
  genre_ids: [GENERI[i]],
  vote_average: 7.4,
  vote_count: i === 1 ? 3 : 900, // il secondo film ha troppo pochi voti per fidarsi
}));

http
  .createServer((richiesta, risposta) => {
    const { searchParams } = new URL(richiesta.url, "http://tmdb.test");
    const nessuno = searchParams.get("with_genres")?.split(",").length === 5;
    risposta.setHeader("content-type", "application/json");
    risposta.end(JSON.stringify({ results: nessuno ? [] : film }));
  })
  .listen(Number(process.argv[2]), "127.0.0.1");
