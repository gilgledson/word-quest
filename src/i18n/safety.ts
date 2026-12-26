import { texts } from ".";

/** Denunciar e bloquear jogador (features/playerSafety): perfil, mensagens do duelo e aba Amigos. */
export const safetyT = texts({
  pt: {
    open: "Denunciar ou bloquear",
    openOf: (n: string) => `Denunciar ou bloquear ${n}`,
    title: "Denunciar ou bloquear",
    ask: (n: string) => `O que aconteceu com ${n}?`,
    reasons: {
      name: "Nome ofensivo",
      harass: "Incomoda ou assedia",
      cheat: "Trapaça",
      other: "Outro motivo",
    },
    alsoBlock: "Bloquear também",
    blockNote:
      "Vocês não vão mais se enfrentar nem trocar convites, amizade, presentes e mensagens. A pessoa não é avisada.",
    send: "Enviar denúncia",
    onlyBlock: "Só bloquear",
    sent: "Denúncia enviada. Nossa equipe vai analisar.",
    sentAndBlocked:
      "Denúncia enviada e jogador bloqueado. Nossa equipe vai analisar.",
    /** A denúncia chegou, mas o bloqueio falhou: dá para tentar só o bloqueio. */
    sentNotBlocked:
      "Denúncia enviada, mas não deu para bloquear. Toque em “Só bloquear”.",
    blocked: "Jogador bloqueado.",
    error: "Não deu para enviar agora. Tente de novo.",
    close: "Fechar",
    youBlocked: "Você bloqueou este jogador.",
    unblock: "Desbloquear",
    unblockOf: (n: string) => `Desbloquear ${n}`,
    unblockError: "Não deu para desbloquear agora. Tente de novo.",
    listTitle: "Jogadores bloqueados",
    blockedName: "Jogador bloqueado",
    roomOfBlocked:
      "Esta partida é de um jogador que você bloqueou. Para jogar, desbloqueie em Perfil, na aba Amigos.",
  },
  en: {
    open: "Report or block",
    openOf: (n: string) => `Report or block ${n}`,
    title: "Report or block",
    ask: (n: string) => `What happened with ${n}?`,
    reasons: {
      name: "Offensive name",
      harass: "Bothering or harassing",
      cheat: "Cheating",
      other: "Something else",
    },
    alsoBlock: "Block them too",
    blockNote:
      "You won't be matched anymore or exchange invites, friend requests, gifts or messages. They won't be told.",
    send: "Send report",
    onlyBlock: "Just block",
    sent: "Report sent. Our team will review it.",
    sentAndBlocked: "Report sent and player blocked. Our team will review it.",
    sentNotBlocked: "Report sent, but we couldn't block. Tap “Just block”.",
    blocked: "Player blocked.",
    error: "Couldn't send it now. Try again.",
    close: "Close",
    youBlocked: "You blocked this player.",
    unblock: "Unblock",
    unblockOf: (n: string) => `Unblock ${n}`,
    unblockError: "Couldn't unblock now. Try again.",
    listTitle: "Blocked players",
    blockedName: "Blocked player",
    roomOfBlocked:
      "This match belongs to a player you blocked. To play, unblock them in Profile, under Friends.",
  },
  es: {
    open: "Denunciar o bloquear",
    openOf: (n: string) => `Denunciar o bloquear a ${n}`,
    title: "Denunciar o bloquear",
    ask: (n: string) => `¿Qué pasó con ${n}?`,
    reasons: {
      name: "Nombre ofensivo",
      harass: "Molesta o acosa",
      cheat: "Trampa",
      other: "Otro motivo",
    },
    alsoBlock: "Bloquear también",
    blockNote:
      "Ya no se van a enfrentar ni a intercambiar invitaciones, amistad, regalos o mensajes. La persona no recibe ningún aviso.",
    send: "Enviar denuncia",
    onlyBlock: "Solo bloquear",
    sent: "Denuncia enviada. Nuestro equipo la va a revisar.",
    sentAndBlocked:
      "Denuncia enviada y jugador bloqueado. Nuestro equipo la va a revisar.",
    sentNotBlocked:
      "Denuncia enviada, pero no se pudo bloquear. Toca “Solo bloquear”.",
    blocked: "Jugador bloqueado.",
    error: "No se pudo enviar ahora. Inténtalo de nuevo.",
    close: "Cerrar",
    youBlocked: "Bloqueaste a este jugador.",
    unblock: "Desbloquear",
    unblockOf: (n: string) => `Desbloquear a ${n}`,
    unblockError: "No se pudo desbloquear ahora. Inténtalo de nuevo.",
    listTitle: "Jugadores bloqueados",
    blockedName: "Jugador bloqueado",
    roomOfBlocked:
      "Esta partida es de un jugador que bloqueaste. Para jugar, desbloquéalo en Perfil, en la pestaña Amigos.",
  },
  fr: {
    open: "Signaler ou bloquer",
    openOf: (n: string) => `Signaler ou bloquer ${n}`,
    title: "Signaler ou bloquer",
    ask: (n: string) => `Que s'est-il passé avec ${n}\u00a0?`,
    reasons: {
      name: "Nom offensant",
      harass: "Dérange ou harcèle",
      cheat: "Triche",
      other: "Autre raison",
    },
    alsoBlock: "Bloquer aussi",
    blockNote:
      "Vous ne vous affronterez plus et n'échangerez plus d'invitations, de demandes d'ami, de cadeaux ni de messages. La personne n'est pas prévenue.",
    send: "Envoyer le signalement",
    onlyBlock: "Bloquer seulement",
    sent: "Signalement envoyé. Notre équipe va l'examiner.",
    sentAndBlocked:
      "Signalement envoyé et joueur bloqué. Notre équipe va l'examiner.",
    sentNotBlocked:
      "Signalement envoyé, mais le blocage a échoué. Touche «\u00a0Bloquer seulement\u00a0».",
    blocked: "Joueur bloqué.",
    error: "Envoi impossible pour l'instant. Réessaie.",
    close: "Fermer",
    youBlocked: "Tu as bloqué ce joueur.",
    unblock: "Débloquer",
    unblockOf: (n: string) => `Débloquer ${n}`,
    unblockError: "Déblocage impossible pour l'instant. Réessaie.",
    listTitle: "Joueurs bloqués",
    blockedName: "Joueur bloqué",
    roomOfBlocked:
      "Cette partie appartient à un joueur que tu as bloqué. Pour jouer, débloque-le dans Profil, onglet Amis.",
  },
});
