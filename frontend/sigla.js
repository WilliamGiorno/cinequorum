// La sigla parte una volta per scheda, prima che si veda la pagina: per questo sta in un file a parte, caricato subito.
// L'animazione è tutta in styles.css; qui si decide solo se farla e quando toglierla.
(() => {
  const sigla = document.getElementById("sigla");
  if (!sigla) return;
  try {
    if (sessionStorage.getItem("cinequorum_sigla")) return sigla.remove();
    sessionStorage.setItem("cinequorum_sigla", "1");
  } catch {
    // senza sessionStorage la si rivede a ogni ricaricamento
  }
  sigla.addEventListener("animationend", (e) => {
    if (e.target === sigla) sigla.remove();
  });
  const salta = () => sigla.classList.add("salta");
  addEventListener("pointerdown", salta, { once: true });
  addEventListener("keydown", salta, { once: true });
})();
