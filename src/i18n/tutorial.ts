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
    clueAfter: ". A resposta vai nas casas destacadas, no sentido da seta.",
    clueGo: "Entendi",
    firstWord: "Monte sua primeira palavra!",
    dragBefore: "Toque nas letras para formar ",
    dragAfter: ".",
    nextLetter: "Próxima letra: ",
    progress: (filled: number, total: number) => `${filled} de ${total} letras`,
    skip: "Pular",
  },
  en: {
    region: "Tutorial",
    complete: "Word completed!",
    tapConfirm: "Tap ✓ to confirm",
    points: (n: number) => `+${n} ${n === 1 ? "point" : "points"}`,
    clueTitle: "This is the clue",
    clueBefore: (clue: string) => `"${clue}" means `,
    clueAfter:
      ". The answer goes in the highlighted squares, following the arrow.",
    clueGo: "Got it",
    firstWord: "Build your first word!",
    dragBefore: "Tap the letters to spell ",
    dragAfter: ".",
    nextLetter: "Next letter: ",
    progress: (filled: number, total: number) =>
      `${filled} of ${total} letters`,
    skip: "Skip",
  },
  es: {
    region: "Tutorial",
    complete: "¡Palabra completa!",
    tapConfirm: "Toca ✓ para confirmar",
    points: (n: number) => `+${n} ${n === 1 ? "punto" : "puntos"}`,
    clueTitle: "Esta es la pista",
    clueBefore: (clue: string) => `"${clue}" es `,
    clueAfter:
      ". La respuesta va en las casillas resaltadas, en el sentido de la flecha.",
    clueGo: "Entendido",
    firstWord: "¡Arma tu primera palabra!",
    dragBefore: "Toca las letras para formar ",
    dragAfter: ".",
    nextLetter: "Siguiente letra: ",
    progress: (filled: number, total: number) => `${filled} de ${total} letras`,
    skip: "Saltar",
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
      `Cada pista é uma charada. Aqui, "${clue}" é ${answer}. Ache a resposta e forme essa palavra com as letras do banco.`,
    pistaGeral:
      "Cada pista é uma charada. Ache a resposta e forme essa palavra com as letras do banco.",
    letrasTitle: "Nem toda letra serve",
    letras:
      "As letras do banco não formam uma palavra inteira. Coloque só as que encaixam na pista, mesmo que seja uma, e confirme. Letra errada tira 1 ponto.",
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
      `Each clue is a riddle. Here, "${clue}" means ${answer}. Find the answer and build that word with your tiles.`,
    pistaGeral:
      "Each clue is a riddle. Find the answer and build that word with your tiles.",
    letrasTitle: "Not every letter fits",
    letras:
      "Your tiles don't spell a whole word. Place only the ones that fit the clue, even just one, and confirm. A wrong letter costs 1 point.",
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
      `Cada pista es un acertijo. Aquí, "${clue}" es ${answer}. Encuentra la respuesta y forma esa palabra con las letras de tu atril.`,
    pistaGeral:
      "Cada pista es un acertijo. Encuentra la respuesta y forma esa palabra con las letras de tu atril.",
    letrasTitle: "No todas las letras sirven",
    letras:
      "Las letras de tu atril no forman una palabra entera. Pon solo las que encajan en la pista, aunque sea una, y confirma. Una letra incorrecta resta 1 punto.",
    trocarTitle: "Cambiar y Ayuda",
    trocar:
      "¿Sin letras útiles? Cambiar renueva las letras de tu atril por unas monedas. La Ayuda pone una de tus letras en la casilla correcta; confirma para sumar el punto.",
    jokerTitle: "Llegó el comodín ★",
    joker:
      "Ponlo en cualquier casilla del tablero. Puedes arrastrarlo a otro lugar; la letra correcta solo aparece al confirmar. Recibes uno por partida.",
  },
});
