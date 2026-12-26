/** Textos do Grande Livro das Palavras (títulos do leitor, raridades, coleções, recompensas). */
import { texts } from "./index";

const pt = {
  title: "Grande Livro das Palavras",
  /** Títulos do leitor, na ordem de READER_TITLES (game/book.ts). */
  readerTitles: [
    "Aprendiz",
    "Explorador de Palavras",
    "Colecionador",
    "Escriba",
    "Sábio das Palavras",
    "Guardião do Conhecimento",
    "Mestre das Palavras",
    "Lenda do Grande Livro",
  ],
  level: (n: number) => `Nível ${n}`,
  rarities: ["Comum", "Incomum", "Rara", "Épica", "Lendária"],
  collections: {
    animals: "Animais",
    nature: "Natureza",
    food: "Alimentos",
    home: "Casa e família",
    body: "Corpo e saúde",
    school: "Escola",
    sports: "Esportes e jogos",
    jobs: "Profissões",
    objects: "Objetos",
    places: "Lugares",
    actions: "Ações",
    feelings: "Sentimentos",
    science: "Ciência",
    culture: "Cultura",
  } as Record<string, string>,
  rewardCount: (n: number) => `${n} palavras descobertas`,
  rewardCollection: (name: string) => `Coleção completa: ${name}`,
  rewardEpic: "Primeira palavra Épica",
  rewardLegendary: "Primeira palavra Lendária",
  rewardWelcome: "Presente de boas-vindas do Livro",
  coins: (n: number) => `+${n} moedas`,
  claim: "Resgatar",
  open: "Abrir o Grande Livro",
  discovered: "Palavras descobertas",
  ofTotal: (n: number, total: number) => `${n} / ${total}`,
  toNextLevel: (n: number) =>
    n === 1
      ? "Falta 1 palavra para o próximo nível"
      : `Faltam ${n} palavras para o próximo nível`,
  nextReward: (n: number, coins: number) =>
    n === 1
      ? `Falta 1 palavra para +${coins} moedas`
      : `Faltam ${n} palavras para +${coins} moedas`,
  toClaim: "Recompensas para resgatar",
  collectionsTitle: "Coleções",
  completed: "Completa",
  others: "Outras descobertas",
  othersHint:
    "Estas palavras entram nas coleções na próxima atualização do livro.",
  empty:
    "Feche palavras na Aventura, no Desafio diário ou na Torre para preencher o livro.",
  loading: "Abrindo o livro…",
  failed: "Não deu para abrir o livro agora. Tente de novo mais tarde.",
  back: "Voltar",
  all: "Todas",
  search: "Buscar nas descobertas",
  hidden: (letters: number) => `Palavra não descoberta, ${letters} letras`,
  noMatch: "Nenhuma descoberta com esse filtro.",
  rarity: "Raridade",
  collection: "Coleção",
  clue: "Pista",
  foundIn: "Onde achou",
  /** Começo da linha "Achada na Torre · andar 1 · 03/12" (t = Torre, d = Diário, a = fase). */
  foundPrefix: (kind: string): string =>
    kind === "t" ? "Achada na" : kind === "d" ? "Achada no" : "Achada em",
  foundAt: (where: string, date: string) =>
    date ? `${where} · ${date}` : where,
  beforeUpdate: "Descoberta antes desta atualização",
  srcLevel: (world: string, n: number) => `${world} ${n}`,
  srcDaily: "Desafio diário",
  srcTower: (n: number) => `Torre · andar ${n}`,
  pending: (n: number) =>
    n === 1 ? "1 recompensa para resgatar" : `${n} recompensas para resgatar`,
  cardText: (n: number, total: number, title: string) =>
    `${n} / ${total} · ${title}`,
  showMore: "Mostrar mais",
  firstTitle: "Suas primeiras descobertas!",
  firstText: "O Grande Livro começou a despertar.",
  newWords: (n: number) => (n === 1 ? "1 palavra nova" : `${n} palavras novas`),
  compact: (n: number) => (n === 1 ? "📖 1 nova:" : `📖 ${n} novas:`),
  reached: (coins: number) => `Recompensa alcançada: +${coins}`,
  seeBook: "Ver meu Grande Livro",
  goalCount: (n: number, coins: number) =>
    n === 1
      ? `Falta 1 palavra para sua próxima recompensa (+${coins}).`
      : `Faltam ${n} palavras para sua próxima recompensa (+${coins}).`,
  goalCollection: (name: string, n: number) =>
    n === 1
      ? `Falta 1 palavra para completar ${name}.`
      : `Você está perto de completar ${name}: faltam ${n}.`,
  goalLevel: (n: number, level: number) =>
    n === 1
      ? `Falta 1 palavra para o nível ${level}.`
      : `Faltam ${n} palavras para o nível ${level}.`,
  claimed: (coins: number) => `+${coins} moedas no seu saldo!`,
  /** Botão do livro na partida (ao lado do banco de letras) e a folha que ele abre. */
  matchShort: "Livro",
  matchLabel: (n: number) =>
    n === 1
      ? "Grande Livro: 1 palavra nova nesta partida"
      : `Grande Livro: ${n} palavras novas nesta partida`,
  matchTitle: "Descobertas desta partida",
  matchEmpty: "Feche palavras inéditas para escrevê-las no livro.",
};

export const bookT = texts<typeof pt>({
  pt,
  en: {
    title: "Great Book of Words",
    readerTitles: [
      "Apprentice",
      "Word Explorer",
      "Collector",
      "Scribe",
      "Word Sage",
      "Keeper of Knowledge",
      "Word Master",
      "Legend of the Great Book",
    ],
    level: (n) => `Level ${n}`,
    rarities: ["Common", "Uncommon", "Rare", "Epic", "Legendary"],
    collections: {
      animals: "Animals",
      nature: "Nature",
      food: "Food",
      home: "Home & family",
      body: "Body & health",
      school: "School",
      sports: "Sports & games",
      jobs: "Jobs",
      objects: "Objects",
      places: "Places",
      actions: "Actions",
      feelings: "Feelings",
      science: "Science",
      culture: "Culture",
    },
    rewardCount: (n) => `${n} words discovered`,
    rewardCollection: (name) => `Collection complete: ${name}`,
    rewardEpic: "First Epic word",
    rewardLegendary: "First Legendary word",
    rewardWelcome: "Welcome gift from the Book",
    coins: (n) => `+${n} coins`,
    claim: "Claim",
    open: "Open the Great Book",
    discovered: "Words discovered",
    ofTotal: (n, total) => `${n} / ${total}`,
    toNextLevel: (n) =>
      n === 1 ? "1 word to the next level" : `${n} words to the next level`,
    nextReward: (n, coins) =>
      n === 1 ? `1 word to +${coins} coins` : `${n} words to +${coins} coins`,
    toClaim: "Rewards to claim",
    collectionsTitle: "Collections",
    completed: "Complete",
    others: "Other discoveries",
    othersHint: "These words join the collections in the next book update.",
    empty:
      "Complete words in the Adventure, the Daily Challenge or the Tower to fill the book.",
    loading: "Opening the book…",
    failed: "Couldn't open the book right now. Try again later.",
    back: "Back",
    all: "All",
    search: "Search your discoveries",
    hidden: (letters) => `Undiscovered word, ${letters} letters`,
    noMatch: "No discoveries match this filter.",
    rarity: "Rarity",
    collection: "Collection",
    clue: "Clue",
    foundIn: "Found in",
    foundPrefix: (kind) => (kind === "a" ? "Found in" : "Found in the"),
    foundAt: (where, date) => (date ? `${where} · ${date}` : where),
    beforeUpdate: "Discovered before this update",
    srcLevel: (world, n) => `${world} ${n}`,
    srcDaily: "Daily Challenge",
    srcTower: (n) => `Tower · floor ${n}`,
    pending: (n) => (n === 1 ? "1 reward to claim" : `${n} rewards to claim`),
    cardText: (n, total, title) => `${n} / ${total} · ${title}`,
    showMore: "Show more",
    firstTitle: "Your first discoveries!",
    firstText: "The Great Book is starting to awaken.",
    newWords: (n) => (n === 1 ? "1 new word" : `${n} new words`),
    compact: (n) => (n === 1 ? "📖 1 new:" : `📖 ${n} new:`),
    reached: (coins) => `Reward reached: +${coins}`,
    seeBook: "See my Great Book",
    goalCount: (n, coins) =>
      n === 1
        ? `1 word to your next reward (+${coins}).`
        : `${n} words to your next reward (+${coins}).`,
    goalCollection: (name, n) =>
      n === 1
        ? `1 word to complete ${name}.`
        : `You're close to completing ${name}: ${n} to go.`,
    goalLevel: (n, level) =>
      n === 1 ? `1 word to level ${level}.` : `${n} words to level ${level}.`,
    claimed: (coins) => `+${coins} coins added!`,
    matchShort: "Book",
    matchLabel: (n) =>
      n === 1
        ? "Great Book: 1 new word this match"
        : `Great Book: ${n} new words this match`,
    matchTitle: "Found this match",
    matchEmpty: "Complete new words to write them in the book.",
  },
  es: {
    title: "Gran Libro de las Palabras",
    readerTitles: [
      "Aprendiz",
      "Explorador de Palabras",
      "Coleccionista",
      "Escriba",
      "Sabio de las Palabras",
      "Guardián del Conocimiento",
      "Maestro de las Palabras",
      "Leyenda del Gran Libro",
    ],
    level: (n) => `Nivel ${n}`,
    rarities: ["Común", "Poco común", "Rara", "Épica", "Legendaria"],
    collections: {
      animals: "Animales",
      nature: "Naturaleza",
      food: "Alimentos",
      home: "Hogar y familia",
      body: "Cuerpo y salud",
      school: "Escuela",
      sports: "Deportes y juegos",
      jobs: "Oficios",
      objects: "Objetos",
      places: "Lugares",
      actions: "Acciones",
      feelings: "Sentimientos",
      science: "Ciencia",
      culture: "Cultura",
    },
    rewardCount: (n) => `${n} palabras descubiertas`,
    rewardCollection: (name) => `Colección completa: ${name}`,
    rewardEpic: "Primera palabra Épica",
    rewardLegendary: "Primera palabra Legendaria",
    rewardWelcome: "Regalo de bienvenida del Libro",
    coins: (n) => `+${n} monedas`,
    claim: "Reclamar",
    open: "Abrir el Gran Libro",
    discovered: "Palabras descubiertas",
    ofTotal: (n, total) => `${n} / ${total}`,
    toNextLevel: (n) =>
      n === 1
        ? "Falta 1 palabra para el siguiente nivel"
        : `Faltan ${n} palabras para el siguiente nivel`,
    nextReward: (n, coins) =>
      n === 1
        ? `Falta 1 palabra para +${coins} monedas`
        : `Faltan ${n} palabras para +${coins} monedas`,
    toClaim: "Recompensas por reclamar",
    collectionsTitle: "Colecciones",
    completed: "Completa",
    others: "Otros descubrimientos",
    othersHint:
      "Estas palabras entran en las colecciones en la próxima actualización del libro.",
    empty:
      "Completa palabras en la Aventura, el Desafío diario o la Torre para llenar el libro.",
    loading: "Abriendo el libro…",
    failed: "No se pudo abrir el libro ahora. Inténtalo más tarde.",
    back: "Volver",
    all: "Todas",
    search: "Buscar en tus descubrimientos",
    hidden: (letters) => `Palabra no descubierta, ${letters} letras`,
    noMatch: "Ningún descubrimiento con este filtro.",
    rarity: "Rareza",
    collection: "Colección",
    clue: "Pista",
    foundIn: "Dónde la encontraste",
    foundPrefix: (kind) =>
      kind === "t"
        ? "Encontrada en la"
        : kind === "d"
          ? "Encontrada en el"
          : "Encontrada en",
    foundAt: (where, date) => (date ? `${where} · ${date}` : where),
    beforeUpdate: "Descubierta antes de esta actualización",
    srcLevel: (world, n) => `${world} ${n}`,
    srcDaily: "Desafío diario",
    srcTower: (n) => `Torre · piso ${n}`,
    pending: (n) =>
      n === 1 ? "1 recompensa por reclamar" : `${n} recompensas por reclamar`,
    cardText: (n, total, title) => `${n} / ${total} · ${title}`,
    showMore: "Mostrar más",
    firstTitle: "¡Tus primeros descubrimientos!",
    firstText: "El Gran Libro empezó a despertar.",
    newWords: (n) => (n === 1 ? "1 palabra nueva" : `${n} palabras nuevas`),
    compact: (n) => (n === 1 ? "📖 1 nueva:" : `📖 ${n} nuevas:`),
    reached: (coins) => `Recompensa alcanzada: +${coins}`,
    seeBook: "Ver mi Gran Libro",
    goalCount: (n, coins) =>
      n === 1
        ? `Falta 1 palabra para tu próxima recompensa (+${coins}).`
        : `Faltan ${n} palabras para tu próxima recompensa (+${coins}).`,
    goalCollection: (name, n) =>
      n === 1
        ? `Falta 1 palabra para completar ${name}.`
        : `Estás cerca de completar ${name}: faltan ${n}.`,
    goalLevel: (n, level) =>
      n === 1
        ? `Falta 1 palabra para el nivel ${level}.`
        : `Faltan ${n} palabras para el nivel ${level}.`,
    claimed: (coins) => `¡+${coins} monedas en tu saldo!`,
    matchShort: "Libro",
    matchLabel: (n) =>
      n === 1
        ? "Gran Libro: 1 palabra nueva en esta partida"
        : `Gran Libro: ${n} palabras nuevas en esta partida`,
    matchTitle: "Descubiertas en esta partida",
    matchEmpty: "Completa palabras nuevas para escribirlas en el libro.",
  },
  fr: {
    title: "Grand Livre des Mots",
    readerTitles: [
      "Apprenti",
      "Explorateur de Mots",
      "Collectionneur",
      "Scribe",
      "Sage des Mots",
      "Gardien du Savoir",
      "Maître des Mots",
      "Légende du Grand Livre",
    ],
    level: (n) => `Niveau ${n}`,
    rarities: ["Commun", "Peu commun", "Rare", "Épique", "Légendaire"],
    collections: {
      animals: "Animaux",
      nature: "Nature",
      food: "Aliments",
      home: "Maison et famille",
      body: "Corps et santé",
      school: "École",
      sports: "Sports et jeux",
      jobs: "Métiers",
      objects: "Objets",
      places: "Lieux",
      actions: "Actions",
      feelings: "Sentiments",
      science: "Science",
      culture: "Culture",
    },
    rewardCount: (n) => (n < 2 ? `${n} mot découvert` : `${n} mots découverts`),
    rewardCollection: (name) => `Collection complète\u00a0: ${name}`,
    rewardEpic: "Premier mot Épique",
    rewardLegendary: "Premier mot Légendaire",
    rewardWelcome: "Cadeau de bienvenue du Livre",
    coins: (n) => `+${n} ${n < 2 ? "pièce" : "pièces"}`,
    claim: "Récupérer",
    open: "Ouvrir le Grand Livre",
    discovered: "Mots découverts",
    ofTotal: (n, total) => `${n} / ${total}`,
    toNextLevel: (n) =>
      n < 2
        ? `Encore ${n} mot avant le prochain niveau`
        : `Encore ${n} mots avant le prochain niveau`,
    nextReward: (n, coins) =>
      n < 2
        ? `Encore ${n} mot pour +${coins} pièces`
        : `Encore ${n} mots pour +${coins} pièces`,
    toClaim: "Récompenses à récupérer",
    collectionsTitle: "Collections",
    completed: "Complète",
    others: "Autres découvertes",
    othersHint:
      "Ces mots rejoindront les collections à la prochaine mise à jour du livre.",
    empty:
      "Complète des mots dans l'Aventure, le Défi du jour ou la Tour pour remplir le livre.",
    loading: "Ouverture du livre…",
    failed: "Impossible d'ouvrir le livre pour l'instant. Réessaie plus tard.",
    back: "Retour",
    all: "Tous",
    search: "Chercher dans tes découvertes",
    hidden: (letters) =>
      `Mot non découvert, ${letters} ${letters < 2 ? "lettre" : "lettres"}`,
    noMatch: "Aucune découverte avec ce filtre.",
    rarity: "Rareté",
    collection: "Collection",
    clue: "Définition",
    foundIn: "Où tu l'as trouvé",
    foundPrefix: (kind) =>
      kind === "t"
        ? "Trouvé dans la"
        : kind === "d"
          ? "Trouvé dans le"
          : "Trouvé dans",
    foundAt: (where, date) => (date ? `${where} · ${date}` : where),
    beforeUpdate: "Découvert avant cette mise à jour",
    srcLevel: (world, n) => `${world} ${n}`,
    srcDaily: "Défi du jour",
    srcTower: (n) => `Tour · étage ${n}`,
    pending: (n) =>
      n < 2 ? `${n} récompense à récupérer` : `${n} récompenses à récupérer`,
    cardText: (n, total, title) => `${n} / ${total} · ${title}`,
    showMore: "Afficher plus",
    firstTitle: "Tes premières découvertes\u00a0!",
    firstText: "Le Grand Livre commence à s'éveiller.",
    newWords: (n) => (n < 2 ? `${n} nouveau mot` : `${n} nouveaux mots`),
    compact: (n) =>
      n < 2 ? `📖 ${n} nouveau\u00a0:` : `📖 ${n} nouveaux\u00a0:`,
    reached: (coins) => `Récompense atteinte\u00a0: +${coins}`,
    seeBook: "Voir mon Grand Livre",
    goalCount: (n, coins) =>
      n < 2
        ? `Encore ${n} mot avant ta prochaine récompense (+${coins}).`
        : `Encore ${n} mots avant ta prochaine récompense (+${coins}).`,
    goalCollection: (name, n) =>
      n < 2
        ? `Encore ${n} mot pour compléter ${name}.`
        : `Tu es près de compléter ${name}\u00a0: encore ${n}.`,
    goalLevel: (n, level) =>
      n < 2
        ? `Encore ${n} mot avant le niveau ${level}.`
        : `Encore ${n} mots avant le niveau ${level}.`,
    claimed: (coins) =>
      `+${coins} ${coins < 2 ? "pièce" : "pièces"} sur ton solde\u00a0!`,
    matchShort: "Livre",
    matchLabel: (n) =>
      n < 2
        ? `Grand Livre\u00a0: ${n} nouveau mot dans cette partie`
        : `Grand Livre\u00a0: ${n} nouveaux mots dans cette partie`,
    matchTitle: "Découvertes de cette partie",
    matchEmpty: "Complète des mots inédits pour les écrire dans le livre.",
  },
});
