// Un TMDB finto per i test nel browser: `discover/movie` con sei film sempre uguali.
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

const su = (...nomi) => nomi.map((provider_name) => ({ provider_name }));
const DOVE = {
  300: { flatrate: su("Netflix", "Amazon Prime Video", "Amazon Prime Video with Ads"), rent: su("Apple TV Store") },
  301: { rent: su("Apple TV Store", "Amazon Video"), buy: su("Apple TV Store") },
  302: { flatrate: su("Disney Plus") },
  303: undefined,
  304: { ads: su("Mediaset Infinity") },
};

http
  .createServer((richiesta, risposta) => {
    const { searchParams, pathname } = new URL(richiesta.url, "http://tmdb.test");
    const id = Number(pathname.match(/^\/movie\/(\d+)\/watch\/providers$/)?.[1]);
    if (id) {
      risposta.statusCode = id in DOVE ? 200 : 500; // di un film TMDB non sa rispondere: la stanza nasce lo stesso
      return risposta.end(JSON.stringify({ results: { IT: DOVE[id] } }));
    }
    const da = searchParams.get("primary_release_date.gte");
    const a = searchParams.get("primary_release_date.lte");
    const results = film.filter(({ release_date }) => (!da || release_date >= da) && (!a || release_date <= a));
    risposta.setHeader("content-type", "application/json");
    risposta.end(JSON.stringify({ results }));
  })
  .listen(Number(process.argv[2]), "127.0.0.1");
