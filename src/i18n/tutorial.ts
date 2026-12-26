/**
 * Textos do tutorial da fase 1: a jogada guiada (`TutorialCoach`), a dica de passos
 * (`TutorialTip`) e os balões do joyride (`GameTour`).
 */
import { texts } from "./index";

/** Jogada guiada: monta a primeira palavra e confirma. */
export const coachText = texts({
  pt: {
    region: "Tutorial",
    complete: "Palavra completa!",
    tapConfirm: "Toque em ✓ para confirmar",
    points: (n: number) => `+${n} pontos`,
    clueTitle: "Esta é a pista",
    clueBefore: (clue: string) => `"${clue}" é `,
    clueAfter: ". Toque nas letras para preencher as casas destacadas.",
    clueGo: "Entendi",
    firstWord: "Monte sua primeira palavra!",
    dragBefore: "Toque nas letras para formar ",
    dragAfter: ".",
    nextLetter: "Próxima letra: ",
    tapLetter: "Toque na letra ",
    welcome: (rival: string) =>
      `Este é seu primeiro duelo contra o ${rival}. Vamos jogar a primeira rodada juntos!`,
    clickLetter: "Clique na letra ",
    orType: " ou digite no teclado",
    progress: (filled: number, total: number) => `${filled} de ${total} letras`,
    riddle: (clue: string) => `"${clue}" é `,
    skip: "Pular",
    hide: "Ocultar",
  },
  en: {
    region: "Tutorial",
    complete: "Word completed!",
    tapConfirm: "Tap ✓ to confirm",
    points: (n: number) => `+${n} ${n === 1 ? "point" : "points"}`,
    clueTitle: "This is the clue",
    clueBefore: (clue: string) => `"${clue}" means `,
    clueAfter: ". Tap the letters to fill the highlighted squares.",
    clueGo: "Got it",
    firstWord: "Build your first word!",
    dragBefore: "Tap the letters to spell ",
    dragAfter: ".",
    nextLetter: "Next letter: ",
    tapLetter: "Tap the letter ",
    welcome: (rival: string) =>
      `This is your first duel against ${rival}. Let's play the first round together!`,
    clickLetter: "Click the letter ",
    orType: " or type it",
    progress: (filled: number, total: number) =>
      `${filled} of ${total} letters`,
    riddle: (clue: string) => `"${clue}" means `,
    skip: "Skip",
    hide: "Hide",
  },
  es: {
    region: "Tutorial",
    complete: "¡Palabra completa!",
    tapConfirm: "Toca ✓ para confirmar",
    points: (n: number) => `+${n} ${n === 1 ? "punto" : "puntos"}`,
    clueTitle: "Esta es la pista",
    clueBefore: (clue: string) => `"${clue}" es `,
    clueAfter: ". Toca las letras para llenar las casillas resaltadas.",
    clueGo: "Entendido",
    firstWord: "¡Arma tu primera palabra!",
    dragBefore: "Toca las letras para formar ",
    dragAfter: ".",
    nextLetter: "Siguiente letra: ",
    tapLetter: "Toca la letra ",
    welcome: (rival: string) =>
      `Este es tu primer duelo contra ${rival}. ¡Juguemos juntos la primera ronda!`,
    clickLetter: "Haz clic en la letra ",
    orType: " o escríbela",
    progress: (filled: number, total: number) => `${filled} de ${total} letras`,
    riddle: (clue: string) => `"${clue}" es `,
    skip: "Saltar",
    hide: "Ocultar",
  },
  fr: {
    region: "Tutoriel",
    complete: "Mot complet\u00a0!",
    tapConfirm: "Touche ✓ pour confirmer",
    points: (n: number) => `+${n} ${n < 2 ? "point" : "points"}`,
    clueTitle: "Voici la définition",
    clueBefore: (clue: string) => `«\u00a0${clue}\u00a0», c'est `,
    clueAfter: ". Touche les lettres pour remplir les cases en surbrillance.",
    clueGo: "Compris",
    firstWord: "Forme ton premier mot\u00a0!",
    dragBefore: "Touche les lettres pour former ",
    dragAfter: ".",
    nextLetter: "Lettre suivante\u00a0: ",
    tapLetter: "Touche la lettre ",
    welcome: (rival: string) =>
      `C'est ton premier duel contre ${rival}. Jouons la première manche ensemble\u00a0!`,
    clickLetter: "Clique sur la lettre ",
    orType: " ou tape-la au clavier",
    progress: (filled: number, total: number) =>
      `${filled} sur ${total} lettres`,
    riddle: (clue: string) => `«\u00a0${clue}\u00a0», c'est `,
    skip: "Passer",
    hide: "Masquer",
  },
});

/** Dica de 4 passos da primeira rodada. */
export const tipText = texts({
  pt: {
    steps: {
      1: "Toque numa letra do banco para jogar",
      2: "Toque em Confirmar: certa +1, errada −1",
      3: "Vez do rival: as letras roxas são dele",
      4: "Sua vez: use só as letras que encaixam",
    } as Record<number, string>,
    tapLetter: (letter: string) => `Toque no ${letter} que brilha para jogar`,
    gotIt: "Entendi",
    skip: "Pular",
  },
  en: {
    steps: {
      1: "Tap a letter in your rack to play",
      2: "Tap Confirm: right +1, wrong −1",
      3: "Rival's turn: the purple letters are theirs",
      4: "Your turn: use only the letters that fit",
    },
    tapLetter: (letter: string) => `Tap the glowing ${letter} to play`,
    gotIt: "Got it",
    skip: "Skip",
  },
  es: {
    steps: {
      1: "Toca una letra de tu atril para jugar",
      2: "Toca Confirmar: correcta +1, incorrecta −1",
      3: "Turno del rival: las letras moradas son suyas",
      4: "Tu turno: usa solo las letras que encajan",
    } as Record<number, string>,
    tapLetter: (letter: string) => `Toca la ${letter} que brilla para jugar`,
    gotIt: "Entendido",
    skip: "Saltar",
  },
  fr: {
    steps: {
      1: "Touche une lettre du chevalet pour jouer",
      2: "Touche Confirmer\u00a0: juste +1, fausse −1",
      3: "Tour du rival\u00a0: les lettres violettes sont les siennes",
      4: "À toi de jouer\u00a0: utilise seulement les lettres qui vont",
    } as Record<number, string>,
    tapLetter: (letter: string) => `Touche le ${letter} qui brille pour jouer`,
    gotIt: "Compris",
    skip: "Passer",
  },
});

/** Balões do joyride: botões e as dicas de conceito. */
export const tourText = texts({
  pt: {
    locale: {
      back: "Voltar",
      close: "Fechar",
      last: "Entendi",
      next: "Próximo",
      nextWithProgress: "Próximo ({current} de {total})",
      skip: "Dispensar",
      open: "Abrir",
    },
    inicioTitle: "Comece pela pista",
    inicio:
      "A resposta vai nas casas azuis, no sentido da seta. Toque em outra pista quando quiser trocar.",
    dueloTitle: "Um de cada vez",
    duelo:
      "Vocês jogam vez a vez. Fechar uma palavra vale a palavra inteira. Quem tiver mais pontos no fim vence!",
    pistaTitle: "Descubra a charada",
    pista: (clue: string, answer: string) =>
      `Cada pista é uma charada: "${clue}" é ${answer}. Coloque só as letras do banco que encaixam, mesmo que seja uma, e confirme. Letra errada tira 1 ponto.`,
    pistaGeral:
      "Cada pista é uma charada. Coloque só as letras do banco que encaixam, mesmo que seja uma, e confirme. Letra errada tira 1 ponto.",
    trocarTitle: "Trocar e Dica",
    trocar:
      "Sem letra útil? Trocar renova as letras do banco por moedas. A Dica coloca uma das suas letras na casa certa; confirme para valer ponto.",
    jokerTitle: "Chegou o curinga ★",
    joker:
      "Coloque-o em qualquer casa do tabuleiro. Você pode arrastá-lo para outro lugar; a letra certa só aparece quando confirmar. Você ganha um por partida.",
  },
  en: {
    locale: {
      back: "Back",
      close: "Close",
      last: "Got it",
      next: "Next",
      nextWithProgress: "Next ({current} of {total})",
      skip: "Skip tips",
      open: "Open",
    },
    inicioTitle: "Start with the clue",
    inicio:
      "The answer goes in the blue squares, in the direction of the arrow. Tap another clue anytime to switch.",
    dueloTitle: "Taking turns",
    duelo:
      "You take turns. Finishing a word scores the whole word. Most points at the end wins!",
    pistaTitle: "Solve the riddle",
    pista: (clue: string, answer: string) =>
      `Each clue is a riddle: "${clue}" means ${answer}. Place only the tiles that fit, even just one, and confirm. A wrong letter costs 1 point.`,
    pistaGeral:
      "Each clue is a riddle. Place only the tiles that fit, even just one, and confirm. A wrong letter costs 1 point.",
    trocarTitle: "Swap and Hint",
    trocar:
      "No useful letter? Swap gives you new tiles for a few coins. Hint puts one of your letters in the right square; confirm it to score.",
    jokerTitle: "You got a wild tile ★",
    joker:
      "Place it on any square of the board. You can drag it somewhere else; the right letter only shows when you confirm. You get one per match.",
  },
  es: {
    locale: {
      back: "Volver",
      close: "Cerrar",
      last: "Entendido",
      next: "Siguiente",
      nextWithProgress: "Siguiente ({current} de {total})",
      skip: "Omitir",
      open: "Abrir",
    },
    inicioTitle: "Empieza por la pista",
    inicio:
      "La respuesta va en las casillas azules, en el sentido de la flecha. Toca otra pista cuando quieras cambiar.",
    dueloTitle: "Por turnos",
    duelo:
      "Juegan por turnos. Completar una palabra suma la palabra entera. ¡Gana quien tenga más puntos al final!",
    pistaTitle: "Descubre el acertijo",
    pista: (clue: string, answer: string) =>
      `Cada pista es un acertijo: "${clue}" es ${answer}. Pon solo las letras de tu atril que encajan, aunque sea una, y confirma. Una letra incorrecta resta 1 punto.`,
    pistaGeral:
      "Cada pista es un acertijo. Pon solo las letras de tu atril que encajan, aunque sea una, y confirma. Una letra incorrecta resta 1 punto.",
    trocarTitle: "Cambiar y Ayuda",
    trocar:
      "¿Sin letras útiles? Cambiar renueva las letras de tu atril por unas monedas. La Ayuda pone una de tus letras en la casilla correcta; confirma para sumar el punto.",
    jokerTitle: "Llegó el comodín ★",
    joker:
      "Ponlo en cualquier casilla del tablero. Puedes arrastrarlo a otro lugar; la letra correcta solo aparece al confirmar. Recibes uno por partida.",
  },
  fr: {
    locale: {
      back: "Retour",
      close: "Fermer",
      last: "Compris",
      next: "Suivant",
      nextWithProgress: "Suivant ({current} sur {total})",
      skip: "Ignorer",
      open: "Ouvrir",
    },
    inicioTitle: "Commence par la définition",
    inicio:
      "La réponse va dans les cases bleues, dans le sens de la flèche. Touche une autre définition quand tu veux changer.",
    dueloTitle: "Chacun son tour",
    duelo:
      "Vous jouez chacun votre tour. Compléter un mot rapporte le mot entier. Celui qui a le plus de points à la fin gagne\u00a0!",
    pistaTitle: "Résous l'énigme",
    pista: (clue: string, answer: string) =>
      `Chaque définition est une énigme\u00a0: «\u00a0${clue}\u00a0», c'est ${answer}. Pose seulement les lettres du chevalet qui vont, même une seule, et confirme. Une lettre fausse enlève 1 point.`,
    pistaGeral:
      "Chaque définition est une énigme. Pose seulement les lettres du chevalet qui vont, même une seule, et confirme. Une lettre fausse enlève 1 point.",
    trocarTitle: "Échanger et Indice",
    trocar:
      "Pas de lettre utile\u00a0? Échanger renouvelle les lettres du chevalet contre des pièces. L'Indice pose une de tes lettres sur la bonne case\u00a0; confirme pour marquer le point.",
    jokerTitle: "Le joker ★ est arrivé",
    joker:
      "Pose-le sur n'importe quelle case du plateau. Tu peux le faire glisser ailleurs\u00a0; la bonne lettre n'apparaît qu'à la confirmation. Tu en reçois un par partie.",
  },
});
