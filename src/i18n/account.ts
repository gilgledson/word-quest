/** Textos da conta Google/Apple (Perfil → Conta, conflito e boas-vindas da web). */
import { texts } from "./index";

const pt = {
  title: "Conta vinculada",
  intro: "Salve seu progresso e continue sua aventura em qualquer dispositivo.",
  link: "Vincular conta Google",
  continueGoogle: "Continuar com Google",
  continueGuest: "Continuar como visitante",
  welcomeTitle: "Bem-vindo ao WordQuest!",
  guest: "Você está jogando como visitante.",
  continueApple: "Continuar com a Apple",
  accountAs: (p: string, who: string) => `Conta ${p}: ${who}`,
  accountLinked: (p: string) => `Conta ${p} vinculada.`,
  addGoogle:
    "Vincule também o Google para abrir esta conta na web e em outros aparelhos.",
  playGames: (on: boolean): string =>
    on ? "Google Play Games conectado." : "Google Play Games não conectado.",
  playConflict:
    "O Google Play Games deste celular está em outro perfil. Seu progresso do Play Games não é misturado com esta conta.",
  limits:
    "Sua conta guarda fases, Grande Livro, conquistas, liga, amigos e duelos. Moedas e itens ainda ficam em cada aparelho — em breve vão junto também.",
  sync: {
    off: "",
    idle: "",
    syncing: "Salvando na nuvem…",
    ok: "Progresso salvo na nuvem.",
    offline:
      "Sem conexão. Seu progresso fica guardado e é enviado quando voltar.",
    error: "Não foi possível salvar agora. Tentaremos de novo.",
  },
  notice: {
    linked: "Pronto! Sua conta está vinculada.",
    switched: "Conta trocada.",
    cancelled: "Login cancelado.",
    offline: "Sem conexão. Tente de novo quando estiver online.",
    error: "Algo deu errado. Tente de novo.",
    emailInUse:
      "Este e-mail já está em outra conta do WordQuest. Entre com a opção que você usou nela.",
    pending:
      "Ainda falta salvar seu progresso na nuvem. Conecte-se e tente de novo — nada foi trocado.",
    signedOut: "Você saiu da conta.",
    sessionLost: "",
    deleteCancelled: "Exclusão cancelada. Nada foi apagado.",
  },
  sessionLost:
    "Sua sessão terminou neste aparelho. Entre de novo para continuar salvando.",
  sessionOther:
    "Este aparelho está em outra conta. Toque para concluir a troca (uma cópia de segurança é feita antes).",
  signInAgain: "Entrar de novo com Google",
  finishSwitch: "Concluir troca de conta",
  signOut: "Sair da conta",
  busy: "Aguarde…",
  conflictTitle: (p: string) => `Esta conta ${p} já tem outro perfil`,
  conflictText: "Nada será misturado. Escolha qual perfil usar neste aparelho.",
  thisDevice: "Neste aparelho",
  otherProfile: (p: string) => `Na conta ${p}`,
  summary: (levels: number, words: number) =>
    `${levels} fases · ${words} palavras`,
  noSummary: "Não foi possível carregar o resumo.",
  stay: "Continuar neste perfil",
  switchTo: (p: string) => `Usar o perfil da conta ${p}`,
  switchWarn:
    "O perfil deste aparelho fica guardado numa cópia de segurança. Moedas e itens deste aparelho ficam com ele e não passam para o outro perfil.",
  confirmSwitch: (p: string) => `Sim, usar o perfil da conta ${p}`,
  moveHere: "Ligar o Google a este perfil",
  moveWarn: (name: string) =>
    `O perfil "${name}" deixa de abrir com esta conta Google (ele continua só no aparelho em que foi criado). O progresso deste aparelho não muda.`,
  confirmMove: "Sim, ligar a este perfil",
  cancel: "Voltar",
  deleteAccount: "Excluir conta",
  deleteTitle: "Excluir sua conta?",
  deleteText:
    "Serão apagados o progresso, as moedas (também as compradas), os itens, a liga, os amigos e as partidas. Num duelo em andamento, a vitória fica com o outro jogador.",
  deleteWarn: "Não dá para desfazer.",
  deletePlus:
    "A assinatura Plus é da loja e continua sendo cobrada: cancele lá também.",
  deleteApple: "A Apple vai pedir para você confirmar.",
  deleteForever: "Excluir para sempre",
  deleting: "Excluindo…",
  keepAccount: "Manter conta",
  deletedTitle: "Conta excluída",
  deletedText: "Seus dados foram apagados deste aparelho e do nosso servidor.",
  deletedRestart: "Começar de novo",
  inAppBrowser:
    "Para entrar com Google, abra o jogo no navegador (Chrome ou Safari).",
};

export const accountT = texts<typeof pt>({
  pt,
  en: {
    title: "Linked account",
    intro: "Save your progress and continue your adventure on any device.",
    link: "Link Google account",
    continueGoogle: "Continue with Google",
    continueGuest: "Continue as guest",
    welcomeTitle: "Welcome to WordQuest!",
    guest: "You are playing as a guest.",
    continueApple: "Continue with Apple",
    accountAs: (p: string, who: string) => `${p} account: ${who}`,
    accountLinked: (p: string) => `${p} account linked.`,
    addGoogle:
      "Link Google too, to open this account on the web and on other devices.",
    playGames: (on: boolean) =>
      on ? "Google Play Games connected." : "Google Play Games not connected.",
    playConflict:
      "This phone's Google Play Games is on another profile. Its Play Games progress is not mixed with this account.",
    limits:
      "Your account keeps levels, the Great Book, achievements, league, friends and duels. Coins and items still stay on each device — they'll travel too soon.",
    sync: {
      off: "",
      idle: "",
      syncing: "Saving to the cloud…",
      ok: "Progress saved to the cloud.",
      offline:
        "No connection. Your progress is kept and sent when you're back.",
      error: "Couldn't save right now. We'll try again.",
    },
    notice: {
      linked: "Done! Your account is linked.",
      switched: "Account switched.",
      cancelled: "Sign-in cancelled.",
      offline: "No connection. Try again when you're online.",
      error: "Something went wrong. Please try again.",
      emailInUse:
        "This email is already in another WordQuest account. Sign in with the option you used there.",
      pending:
        "Your progress isn't saved to the cloud yet. Connect and try again — nothing was changed.",
      signedOut: "You signed out.",
      sessionLost: "",
      deleteCancelled: "Deletion cancelled. Nothing was erased.",
    },
    sessionLost:
      "Your session ended on this device. Sign in again to keep saving.",
    sessionOther:
      "This device is on another account. Tap to finish the switch (a backup is made first).",
    signInAgain: "Sign in again with Google",
    finishSwitch: "Finish account switch",
    signOut: "Sign out",
    busy: "Please wait…",
    conflictTitle: (p: string) =>
      `This ${p} account already has another profile`,
    conflictText:
      "Nothing will be mixed. Choose which profile to use on this device.",
    thisDevice: "On this device",
    otherProfile: (p: string) => `In the ${p} account`,
    summary: (levels: number, words: number) =>
      `${levels} levels · ${words} words`,
    noSummary: "Couldn't load the summary.",
    stay: "Keep this profile",
    switchTo: (p: string) => `Use the ${p} account's profile`,
    switchWarn:
      "This device's profile is kept in a backup. This device's coins and items stay with it and don't move to the other profile.",
    confirmSwitch: (p: string) => `Yes, use the ${p} account's profile`,
    moveHere: "Link Google to this profile",
    moveWarn: (name: string) =>
      `The "${name}" profile will no longer open with this Google account (it stays only on the device where it was created). This device's progress doesn't change.`,
    confirmMove: "Yes, link to this profile",
    cancel: "Back",
    deleteAccount: "Delete account",
    deleteTitle: "Delete your account?",
    deleteText:
      "Your progress, coins (including purchased ones), items, league, friends and matches will be erased. In a duel in progress, the other player wins.",
    deleteWarn: "This can't be undone.",
    deletePlus:
      "Your Plus subscription belongs to the store and will keep being charged: cancel it there too.",
    deleteApple: "Apple will ask you to confirm.",
    deleteForever: "Delete forever",
    deleting: "Deleting…",
    keepAccount: "Keep account",
    deletedTitle: "Account deleted",
    deletedText: "Your data was erased from this device and from our server.",
    deletedRestart: "Start over",
    inAppBrowser:
      "To sign in with Google, open the game in your browser (Chrome or Safari).",
  },
  es: {
    title: "Cuenta vinculada",
    intro: "Guarda tu progreso y sigue tu aventura en cualquier dispositivo.",
    link: "Vincular cuenta de Google",
    continueGoogle: "Continuar con Google",
    continueGuest: "Continuar como invitado",
    welcomeTitle: "¡Bienvenido a WordQuest!",
    guest: "Estás jugando como invitado.",
    continueApple: "Continuar con Apple",
    accountAs: (p: string, who: string) => `Cuenta de ${p}: ${who}`,
    accountLinked: (p: string) => `Cuenta de ${p} vinculada.`,
    addGoogle:
      "Vincula también Google para abrir esta cuenta en la web y en otros dispositivos.",
    playGames: (on: boolean) =>
      on ? "Google Play Juegos conectado." : "Google Play Juegos no conectado.",
    playConflict:
      "El Google Play Juegos de este teléfono está en otro perfil. Su progreso de Play Juegos no se mezcla con esta cuenta.",
    limits:
      "Tu cuenta guarda niveles, el Gran Libro, logros, liga, amigos y duelos. Las monedas y los objetos todavía quedan en cada dispositivo — pronto viajarán también.",
    sync: {
      off: "",
      idle: "",
      syncing: "Guardando en la nube…",
      ok: "Progreso guardado en la nube.",
      offline: "Sin conexión. Tu progreso queda guardado y se envía al volver.",
      error: "No se pudo guardar ahora. Lo intentaremos de nuevo.",
    },
    notice: {
      linked: "¡Listo! Tu cuenta está vinculada.",
      switched: "Cuenta cambiada.",
      cancelled: "Inicio de sesión cancelado.",
      offline: "Sin conexión. Inténtalo de nuevo cuando estés en línea.",
      error: "Algo salió mal. Inténtalo de nuevo.",
      emailInUse:
        "Este correo ya está en otra cuenta de WordQuest. Entra con la opción que usaste en ella.",
      pending:
        "Tu progreso todavía no está guardado en la nube. Conéctate y vuelve a intentarlo — no se cambió nada.",
      signedOut: "Cerraste sesión.",
      sessionLost: "",
      deleteCancelled: "Eliminación cancelada. No se borró nada.",
    },
    sessionLost:
      "Tu sesión terminó en este dispositivo. Vuelve a entrar para seguir guardando.",
    sessionOther:
      "Este dispositivo está en otra cuenta. Toca para terminar el cambio (antes se hace una copia de seguridad).",
    signInAgain: "Volver a entrar con Google",
    finishSwitch: "Terminar cambio de cuenta",
    signOut: "Cerrar sesión",
    busy: "Espera…",
    conflictTitle: (p: string) => `Esta cuenta de ${p} ya tiene otro perfil`,
    conflictText:
      "No se mezclará nada. Elige qué perfil usar en este dispositivo.",
    thisDevice: "En este dispositivo",
    otherProfile: (p: string) => `En la cuenta de ${p}`,
    summary: (levels: number, words: number) =>
      `${levels} niveles · ${words} palabras`,
    noSummary: "No se pudo cargar el resumen.",
    stay: "Seguir con este perfil",
    switchTo: (p: string) => `Usar el perfil de la cuenta de ${p}`,
    switchWarn:
      "El perfil de este dispositivo queda en una copia de seguridad. Las monedas y los objetos de este dispositivo se quedan con él y no pasan al otro perfil.",
    confirmSwitch: (p: string) => `Sí, usar el perfil de la cuenta de ${p}`,
    moveHere: "Vincular Google a este perfil",
    moveWarn: (name: string) =>
      `El perfil "${name}" deja de abrirse con esta cuenta de Google (sigue solo en el dispositivo donde se creó). El progreso de este dispositivo no cambia.`,
    confirmMove: "Sí, vincular a este perfil",
    cancel: "Volver",
    deleteAccount: "Eliminar cuenta",
    deleteTitle: "¿Eliminar tu cuenta?",
    deleteText:
      "Se borrarán el progreso, las monedas (también las compradas), los objetos, la liga, los amigos y las partidas. En un duelo en curso, gana el otro jugador.",
    deleteWarn: "No se puede deshacer.",
    deletePlus:
      "La suscripción Plus es de la tienda y se seguirá cobrando: cancélala allí también.",
    deleteApple: "Apple te pedirá que confirmes.",
    deleteForever: "Eliminar para siempre",
    deleting: "Eliminando…",
    keepAccount: "Conservar cuenta",
    deletedTitle: "Cuenta eliminada",
    deletedText:
      "Tus datos se borraron de este dispositivo y de nuestro servidor.",
    deletedRestart: "Empezar de nuevo",
    inAppBrowser:
      "Para entrar con Google, abre el juego en tu navegador (Chrome o Safari).",
  },
  fr: {
    title: "Compte associé",
    intro:
      "Sauvegarde ta progression et poursuis ton aventure sur n'importe quel appareil.",
    link: "Associer un compte Google",
    continueGoogle: "Continuer avec Google",
    continueGuest: "Continuer en tant qu'invité",
    welcomeTitle: "Bienvenue dans WordQuest\u00a0!",
    guest: "Tu joues en tant qu'invité.",
    continueApple: "Continuer avec Apple",
    accountAs: (p: string, who: string) => `Compte ${p}\u00a0: ${who}`,
    accountLinked: (p: string) => `Compte ${p} associé.`,
    addGoogle:
      "Associe aussi Google pour ouvrir ce compte sur le web et sur d'autres appareils.",
    playGames: (on: boolean): string =>
      on ? "Google Play Games connecté." : "Google Play Games non connecté.",
    playConflict:
      "Le Google Play Games de ce téléphone est sur un autre profil. Ta progression Play Games n'est pas mélangée avec ce compte.",
    limits:
      "Ton compte garde les niveaux, le Grand Livre, les succès, la ligue, les amis et les duels. Les pièces et les objets restent encore sur chaque appareil — bientôt, ils suivront aussi.",
    sync: {
      off: "",
      idle: "",
      syncing: "Sauvegarde dans le cloud…",
      ok: "Progression sauvegardée dans le cloud.",
      offline:
        "Pas de connexion. Ta progression est conservée et sera envoyée au retour du réseau.",
      error: "Sauvegarde impossible pour l'instant. Nous réessaierons.",
    },
    notice: {
      linked: "C'est fait\u00a0! Ton compte est associé.",
      switched: "Compte changé.",
      cancelled: "Connexion annulée.",
      offline: "Pas de connexion. Réessaie quand tu seras en ligne.",
      error: "Un problème est survenu. Réessaie.",
      emailInUse:
        "Cette adresse e-mail est déjà dans un autre compte WordQuest. Connecte-toi avec l'option que tu y as utilisée.",
      pending:
        "Ta progression n'est pas encore sauvegardée dans le cloud. Connecte-toi à Internet et réessaie — rien n'a été changé.",
      signedOut: "Tu es déconnecté du compte.",
      sessionLost: "",
      deleteCancelled: "Suppression annulée. Rien n'a été effacé.",
    },
    sessionLost:
      "Ta session a pris fin sur cet appareil. Reconnecte-toi pour continuer à sauvegarder.",
    sessionOther:
      "Cet appareil est sur un autre compte. Touche pour terminer le changement (une copie de sauvegarde est faite avant).",
    signInAgain: "Se reconnecter avec Google",
    finishSwitch: "Terminer le changement de compte",
    signOut: "Se déconnecter",
    busy: "Patiente…",
    conflictTitle: (p: string) => `Ce compte ${p} a déjà un autre profil`,
    conflictText:
      "Rien ne sera mélangé. Choisis le profil à utiliser sur cet appareil.",
    thisDevice: "Sur cet appareil",
    otherProfile: (p: string) => `Sur le compte ${p}`,
    summary: (levels: number, words: number) =>
      `${levels} ${levels < 2 ? "niveau" : "niveaux"} · ${words} ${words < 2 ? "mot" : "mots"}`,
    noSummary: "Impossible de charger le résumé.",
    stay: "Continuer avec ce profil",
    switchTo: (p: string) => `Utiliser le profil du compte ${p}`,
    switchWarn:
      "Le profil de cet appareil est conservé dans une copie de sauvegarde. Les pièces et les objets de cet appareil restent avec lui et ne passent pas à l'autre profil.",
    confirmSwitch: (p: string) => `Oui, utiliser le profil du compte ${p}`,
    moveHere: "Associer Google à ce profil",
    moveWarn: (name: string) =>
      `Le profil «\u00a0${name}\u00a0» ne s'ouvrira plus avec ce compte Google (il reste uniquement sur l'appareil où il a été créé). La progression de cet appareil ne change pas.`,
    confirmMove: "Oui, associer à ce profil",
    cancel: "Retour",
    deleteAccount: "Supprimer le compte",
    deleteTitle: "Supprimer ton compte\u00a0?",
    deleteText:
      "Ta progression, tes pièces (y compris celles achetées), tes objets, ta ligue, tes amis et tes parties seront effacés. Dans un duel en cours, la victoire revient à l'autre joueur.",
    deleteWarn: "Cette action est irréversible.",
    deletePlus:
      "L'abonnement Plus dépend de la boutique d'applications et continuera d'être facturé\u00a0: résilie-le là-bas aussi.",
    deleteApple: "Apple te demandera de confirmer.",
    deleteForever: "Supprimer définitivement",
    deleting: "Suppression…",
    keepAccount: "Garder le compte",
    deletedTitle: "Compte supprimé",
    deletedText:
      "Tes données ont été effacées de cet appareil et de notre serveur.",
    deletedRestart: "Recommencer",
    inAppBrowser:
      "Pour te connecter avec Google, ouvre le jeu dans ton navigateur (Chrome ou Safari).",
  },
});
