// Medição do site wordquest.com.br no mesmo Google Analytics do jogo: visitas às páginas
// (page_view) e cliques nos botões de baixar, jogar no navegador e abrir o app (site_cta_click).
// Mesma regra do jogo: sem sinais do Google nem personalização de anúncios, e nada que identifique
// a pessoa (o código do convite não vai no endereço medido).
(function () {
  // Só o site publicado: testes locais e cópias não entram nos relatórios.
  if (!/(^|\.)wordquest\.com\.br$/.test(location.hostname)) return;
  var ID = "G-ZYZ48LXV3C";
  var page = /^\/c(\/|$)/.test(location.pathname)
    ? "convite"
    : /^\/privacidade/.test(location.pathname)
      ? "privacidade"
      : "inicio";
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  // Só medição de uso: nada de anúncios (armazenamento, dados ou personalização).
  gtag("consent", "default", {
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    analytics_storage: "granted",
  });
  gtag("js", new Date());
  // Antes do config: é assim que o gtag respeita (sem os pedidos de públicos do Google).
  gtag("set", "allow_google_signals", false);
  gtag("set", "allow_ad_personalization_signals", false);
  gtag("config", ID, {
    // O convite leva o código da sala no endereço: mede só "/c/".
    page_location:
      page === "convite"
        ? location.origin + "/c/" + location.search
        : location.href,
    page_path: page === "convite" ? "/c/" : location.pathname,
    // Quem veio do convite para a página inicial também não leva o código.
    page_referrer: document.referrer.replace(/\/c\/[^/?#]+/, "/c/"),
    site_page: page,
  });

  /** Qual botão foi tocado, pelo destino do link. */
  function ctaOf(href) {
    if (/play\.google\.com/.test(href)) return "play";
    if (/jogar\.wordquest\.com\.br/.test(href)) return "web";
    if (/^intent:/.test(href)) return "abrir_app";
    return "";
  }
  document.addEventListener(
    "click",
    function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a") : null;
      if (!a) return;
      var cta = ctaOf(a.href || "");
      if (!cta) return;
      var spot = a.closest("[data-place]");
      gtag("event", "site_cta_click", {
        cta: cta,
        place: spot ? spot.getAttribute("data-place") : a.id || "",
        site_page: page,
      });
    },
    true,
  );

  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
  document.head.appendChild(s);
})();
