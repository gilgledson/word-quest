/**
 * Pedido de amizade com um toque (ranking da liga e perfil): o vínculo com outro jogador visto daqui
 * e o envio do pedido (ou o aceite, se ele já pediu). Referência:
 * docs/referencias/amizade-liga-home-chatgpt.png.
 */
import { create } from "zustand";
import { onlineBackend } from "../services/online";
import { enableDuelPush } from "../services/push";
import { track } from "../services/telemetry";
import { markFriendsSeen, myEntry, useInbox } from "./inbox";

/** Pedidos enviados nesta abertura do app (o servidor guarda; aqui é só para o botão mudar na hora). */
export const useSentRequests = create<{ sent: string[] }>(() => ({
  sent: [],
}));

export type Bond = "friend" | "received" | "sent" | "none";

/** Vínculo com `uid`: amigos, pedido recebido dele, pedido enviado agora ou nada. */
export function useBond(uid: string): Bond {
  const friend = useInbox((s) => s.friends.some((f) => f.uid === uid));
  const received = useInbox((s) => s.requests.some((r) => r.uid === uid));
  const sent = useSentRequests((s) => s.sent.includes(uid));
  return friend ? "friend" : received ? "received" : sent ? "sent" : "none";
}

/**
 * Pede amizade a `uid` ou, se ele já pediu, aceita. `from` diz de onde veio o toque (medição).
 * Falha (sem internet, servidor recusou) sobe como erro.
 */
export async function befriend(uid: string, from: string): Promise<Bond> {
  const b = await onlineBackend();
  const request = useInbox.getState().requests.find((r) => r.uid === uid);
  if (request) {
    await b.answerFriend?.(request, true, myEntry());
    markFriendsSeen([uid]);
    track("friend_accept", { from });
    useInbox.setState((s) => ({
      requests: s.requests.filter((r) => r.uid !== uid),
      friends: s.friends.some((f) => f.uid === uid)
        ? s.friends
        : [...s.friends, { ...request, at: Date.now() }],
    }));
    void enableDuelPush({ ask: true });
    return "friend";
  }
  await b.askFriend?.(uid, myEntry());
  track("friend_request", { from });
  useSentRequests.setState((s) => ({ sent: [...s.sent, uid] }));
  // Quer saber quando o outro aceitar: hora certa de pedir a permissão de avisos.
  void enableDuelPush({ ask: true });
  return "sent";
}
