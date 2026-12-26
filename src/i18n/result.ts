/**
 * Textos do fim da partida (cartão do resultado), do botão de compartilhar, do texto compartilhado
 * (desafio do dia e tabuleiro) e do baú.
 */
import { texts } from "./index";

/** Cartão do resultado (`ResultSheet`). */
export const resultText = texts({
  pt: {
    win: "Você venceu!",
    draw: "Empate!",
    loss: (rival: string) => `${rival} venceu`,
    back: "Voltar",
    otherTheme: "Outro tema",
    rematch: "Revanche",
    rematchRetry: "Revanche: tentar de novo",
    rematchReplay: "Revanche: jogar de novo",
    sheet: "Resultado da partida",
    viewBoard: "Ver tabuleiro",
    viewResult: (title: string) => `Ver resultado: ${title}`,
    finalScore: "Placar final",
    pts: "pts",
    lossCost: (n: number) => `A derrota custou ${n} moedas`,
    dailyReward: (n: number) => `Recompensa diária: ${n} moedas`,
    duelReward: (n: number) => `Recompensa do duelo: ${n} moedas`,
    /** Palavra depois do "+5" / "−5" visível. */
    coins: (_n: number) => "moedas",
    achievements: (n: number): string => (n === 1 ? "Conquista" : "Conquistas"),
    claimInProfile: ". Resgate no Perfil.",
    newWorld: "Novo mundo aberto: ",
    newWorldEnd: "!",
    dailyHint: "Uma chance por dia: volte amanhã para um novo desafio.",
    dailyTomorrow: "Novo desafio amanhã!",
    inviteLabel: "Desafiar um amigo online",
    invite: "Desafie um amigo: ",
    duelPushTitle: "Agora contra gente de verdade!",
    duelPushSub: "Duelo online com jogadores do mundo todo.",
    duelPushCta: "Duelar online",
    nextLevel: "Próxima fase",
    nextLevelVs: (rival: string) => `Próxima fase · vs ${rival}`,
    share: "Compartilhar",
  },
  en: {
    win: "You won!",
    draw: "Draw!",
    loss: (rival: string) => `${rival} won`,
    back: "Back",
    otherTheme: "New theme",
    rematch: "Rematch",
    rematchRetry: "Rematch: try again",
    rematchReplay: "Rematch: play again",
    sheet: "Match result",
    viewBoard: "View board",
    viewResult: (title: string) => `View result: ${title}`,
    finalScore: "Final score",
    pts: "pts",
    lossCost: (n: number) => `The loss cost ${n} ${n === 1 ? "coin" : "coins"}`,
    dailyReward: (n: number) =>
      `Daily reward: ${n} ${n === 1 ? "coin" : "coins"}`,
    duelReward: (n: number) =>
      `Duel reward: ${n} ${n === 1 ? "coin" : "coins"}`,
    coins: (n: number) => (n === 1 ? "coin" : "coins"),
    achievements: (n: number) => (n === 1 ? "Achievement" : "Achievements"),
    claimInProfile: ". Claim it in your Profile.",
    newWorld: "New world unlocked: ",
    newWorldEnd: "!",
    dailyHint: "One try per day: come back tomorrow for a new challenge.",
    dailyTomorrow: "New challenge tomorrow!",
    inviteLabel: "Challenge a friend online",
    invite: "Challenge a friend: ",
    duelPushTitle: "Now take on real people!",
    duelPushSub: "Online duels with players from around the world.",
    duelPushCta: "Duel online",
    nextLevel: "Next level",
    nextLevelVs: (rival: string) => `Next level · vs ${rival}`,
    share: "Share",
  },
  es: {
    win: "¡Ganaste!",
    draw: "¡Empate!",
    loss: (rival: string) => `${rival} ganó`,
    back: "Volver",
    otherTheme: "Otro tema",
    rematch: "Revancha",
    rematchRetry: "Revancha: intentar de nuevo",
    rematchReplay: "Revancha: jugar de nuevo",
    sheet: "Resultado de la partida",
    viewBoard: "Ver tablero",
    viewResult: (title: string) => `Ver resultado: ${title}`,
    finalScore: "Marcador final",
    pts: "pts",
    lossCost: (n: number) =>
      `La derrota costó ${n} ${n === 1 ? "moneda" : "monedas"}`,
    dailyReward: (n: number) =>
      `Recompensa diaria: ${n} ${n === 1 ? "moneda" : "monedas"}`,
    duelReward: (n: number) =>
      `Recompensa del duelo: ${n} ${n === 1 ? "moneda" : "monedas"}`,
    coins: (n: number) => (n === 1 ? "moneda" : "monedas"),
    achievements: (n: number) => (n === 1 ? "Logro" : "Logros"),
    claimInProfile: ". Reclámalo en tu Perfil.",
    newWorld: "¡Nuevo mundo desbloqueado: ",
    newWorldEnd: "!",
    dailyHint: "Una oportunidad por día: vuelve mañana para un nuevo desafío.",
    dailyTomorrow: "¡Nuevo desafío mañana!",
    inviteLabel: "Desafiar a un amigo en línea",
    invite: "Desafía a un amigo: ",
    duelPushTitle: "¡Ahora contra gente de verdad!",
    duelPushSub: "Duelo en línea con jugadores de todo el mundo.",
    duelPushCta: "Duelar en línea",
    nextLevel: "Siguiente nivel",
    nextLevelVs: (rival: string) => `Siguiente nivel · vs ${rival}`,
    share: "Compartir",
  },
  fr: {
    win: "Tu as gagné\u00a0!",
    draw: "Égalité\u00a0!",
    loss: (rival: string) => `${rival} a gagné`,
    back: "Retour",
    otherTheme: "Autre thème",
    rematch: "Revanche",
    rematchRetry: "Revanche\u00a0: réessayer",
    rematchReplay: "Revanche\u00a0: rejouer",
    sheet: "Résultat de la partie",
    viewBoard: "Voir le plateau",
    viewResult: (title: string) => `Voir le résultat\u00a0: ${title}`,
    finalScore: "Score final",
    pts: "pts",
    lossCost: (n: number) =>
      `La défaite a coûté ${n} ${n < 2 ? "pièce" : "pièces"}`,
    dailyReward: (n: number) =>
      `Récompense du jour\u00a0: ${n} ${n < 2 ? "pièce" : "pièces"}`,
    duelReward: (n: number) =>
      `Récompense du duel\u00a0: ${n} ${n < 2 ? "pièce" : "pièces"}`,
    coins: (n: number) => (Math.abs(n) < 2 ? "pièce" : "pièces"),
    achievements: (_n: number): string => "Succès",
    claimInProfile: ". À récupérer dans le Profil.",
    newWorld: "Nouveau monde ouvert\u00a0: ",
    newWorldEnd: "\u00a0!",
    dailyHint:
      "Une chance par jour\u00a0: reviens demain pour un nouveau défi.",
    dailyTomorrow: "Nouveau défi demain\u00a0!",
    inviteLabel: "Défier un ami en ligne",
    invite: "Défie un ami\u00a0: ",
    duelPushTitle: "Maintenant, contre de vrais joueurs\u00a0!",
    duelPushSub: "Duel en ligne avec des joueurs du monde entier.",
    duelPushCta: "Duel en ligne",
    nextLevel: "Niveau suivant",
    nextLevelVs: (rival: string) => `Niveau suivant · vs ${rival}`,
    share: "Partager",
  },
});

/** Botão de compartilhar e a folha do sistema (`ShareResultButton`, `shareText`). */
export const shareUiText = texts({
  pt: {
    shareResult: "Compartilhar resultado",
    copied: "Resultado copiado! É só colar na conversa.",
    sendInvite: "Enviar convite",
  },
  en: {
    shareResult: "Share result",
    copied: "Result copied! Just paste it into a chat.",
    sendInvite: "Send invite",
  },
  es: {
    shareResult: "Compartir resultado",
    copied: "¡Resultado copiado! Solo pégalo en el chat.",
    sendInvite: "Enviar invitación",
  },
  fr: {
    shareResult: "Partager le résultat",
    copied:
      "Résultat copié\u00a0! Il suffit de le coller dans la conversation.",
    sendInvite: "Envoyer l'invitation",
  },
});

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Texto que o jogador compartilha (`dailyShare.ts`). Os emojis ficam iguais nos dois idiomas. */
export const sharedText = texts({
  pt: {
    win: (rival: string) => `⚔️ Vitória sobre ${rival}!`,
    draw: (rival: string) => `🤝 Empate com ${rival}!`,
    loss: (rival: string) => `😤 Derrota para ${rival}`,
    dailyTitle: (day: string, month: string) =>
      `🏆 WordQuest · Desafio de ${day}/${month}`,
    myLetters: (mine: number, rival: string, theirs: number) =>
      `🟦 minhas letras: ${mine} · 🟥 ${rival}: ${theirs}`,
    score: (p: number, ai: number) => `🎯 Pontuação: ${p} × ${ai}`,
    misses: (n: number) => `❌ ${count(n, "erro", "erros")}`,
    noMisses: "✅ sem erros",
    hints: (n: number) => `💡 ${count(n, "dica", "dicas")}`,
    noHints: "💡 sem dicas",
    streak: (n: number) => `🔥 ${n} dias seguidos`,
    beatMe: "Consegue me vencer?",
    boardLegend: (rival: string) =>
      `Preenchidas: minhas letras · Vazadas: ${rival}`,
    best: (word: string) => `🔥 Melhor palavra: ${word}`,
  },
  en: {
    win: (rival: string) => `⚔️ Won against ${rival}!`,
    draw: (rival: string) => `🤝 Draw with ${rival}!`,
    loss: (rival: string) => `😤 Lost to ${rival}`,
    dailyTitle: (day: string, month: string) =>
      `🏆 WordQuest · Daily challenge ${month}/${day}`,
    myLetters: (mine: number, rival: string, theirs: number) =>
      `🟦 my letters: ${mine} · 🟥 ${rival}: ${theirs}`,
    score: (p: number, ai: number) => `🎯 Score: ${p} × ${ai}`,
    misses: (n: number) => `❌ ${count(n, "mistake", "mistakes")}`,
    noMisses: "✅ no mistakes",
    hints: (n: number) => `💡 ${count(n, "hint", "hints")}`,
    noHints: "💡 no hints",
    streak: (n: number) => `🔥 ${n}-day streak`,
    beatMe: "Can you beat me?",
    boardLegend: (rival: string) => `Filled: my letters · Outlined: ${rival}`,
    best: (word: string) => `🔥 Best word: ${word}`,
  },
  es: {
    win: (rival: string) => `⚔️ ¡Victoria contra ${rival}!`,
    draw: (rival: string) => `🤝 ¡Empate con ${rival}!`,
    loss: (rival: string) => `😤 Derrota ante ${rival}`,
    dailyTitle: (day: string, month: string) =>
      `🏆 WordQuest · Desafío del ${day}/${month}`,
    myLetters: (mine: number, rival: string, theirs: number) =>
      `🟦 mis letras: ${mine} · 🟥 ${rival}: ${theirs}`,
    score: (p: number, ai: number) => `🎯 Puntuación: ${p} × ${ai}`,
    misses: (n: number) => `❌ ${count(n, "error", "errores")}`,
    noMisses: "✅ sin errores",
    hints: (n: number) => `💡 ${count(n, "ayuda", "ayudas")}`,
    noHints: "💡 sin ayudas",
    streak: (n: number) => `🔥 ${n} días seguidos`,
    beatMe: "¿Puedes ganarme?",
    boardLegend: (rival: string) => `Rellenas: mis letras · Vacías: ${rival}`,
    best: (word: string) => `🔥 Mejor palabra: ${word}`,
  },
  fr: {
    win: (rival: string) => `⚔️ Victoire contre ${rival}\u00a0!`,
    draw: (rival: string) => `🤝 Égalité avec ${rival}\u00a0!`,
    loss: (rival: string) => `😤 Défaite contre ${rival}`,
    dailyTitle: (day: string, month: string) =>
      `🏆 WordQuest · Défi du ${day}/${month}`,
    myLetters: (mine: number, rival: string, theirs: number) =>
      `🟦 mes lettres\u00a0: ${mine} · 🟥 ${rival}\u00a0: ${theirs}`,
    score: (p: number, ai: number) => `🎯 Score\u00a0: ${p} × ${ai}`,
    misses: (n: number) => `❌ ${n} ${n < 2 ? "erreur" : "erreurs"}`,
    noMisses: "✅ sans erreur",
    hints: (n: number) => `💡 ${n} ${n < 2 ? "indice" : "indices"}`,
    noHints: "💡 sans indice",
    streak: (n: number) => `🔥 ${n} jours de suite`,
    beatMe: "Tu peux me battre\u00a0?",
    boardLegend: (rival: string) =>
      `Pleines\u00a0: mes lettres · Vides\u00a0: ${rival}`,
    best: (word: string) => `🔥 Meilleur mot\u00a0: ${word}`,
  },
});

/** Baú aberto na tela inicial (`ChestReward`). */
export const chestText = texts({
  pt: {
    opened: "Baú aberto!",
    coins: (_n: number) => "moedas",
  },
  en: {
    opened: "Chest opened!",
    coins: (n: number) => (n === 1 ? "coin" : "coins"),
  },
  es: {
    opened: "¡Cofre abierto!",
    coins: (n: number) => (n === 1 ? "moneda" : "monedas"),
  },
  fr: {
    opened: "Coffre ouvert\u00a0!",
    coins: (n: number) => (n < 2 ? "pièce" : "pièces"),
  },
});
