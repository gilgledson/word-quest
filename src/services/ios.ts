/**
 * O jogo como app do iPhone. Os textos de lá não podem citar a Play Store nem o Android (regra da
 * App Store) e a loja é outra.
 */
import { Capacitor } from "@capacitor/core";

export const isIos = () => Capacitor.getPlatform() === "ios";

/**
 * Baú da sorte e aposta de moedas no duelo. No iPhone não existem (pedido do dono, 26/12/2026): a
 * App Store conta o baú como caixa de itens (18 anos no Brasil) e a aposta como jogo de azar
 * simulado (18 anos na Austrália), mesmo só com moedas ganhas jogando. Voltar com um deles exige
 * refazer a classificação etária.
 */
export const chanceAllowed = () => !isIos();

/**
 * Número do app na App Store. Vazio até ele ser publicado (ficha 6852430382): antes disso a página
 * da loja não abre, então "Avaliar o jogo" fica escondido.
 */
export const APP_STORE_ID: string = "";
