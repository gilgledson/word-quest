/**
 * O plugin nativo `Billing` (BillingPlugin.java) é um só para os pacotes de moedas e para o Plus /
 * "Sem anúncios": registrá-lo duas vezes faz o Capacitor reclamar. Cada serviço lê só os métodos
 * que usa, com o próprio tipo.
 */
import { registerPlugin } from "@capacitor/core";

export const billingPlugin = registerPlugin("Billing");
