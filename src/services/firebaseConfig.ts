import { isSealedPortal } from "./platform";
/**
 * Projeto do Firebase usado pelo duelo ao vivo (Console do Firebase > Configurações do projeto >
 * Seus apps > app da Web). Estes valores identificam o projeto e são públicos por natureza: quem
 * protege os dados são as regras do banco, não o segredo deles. Com `apiKey` vazio o modo online
 * fica desligado.
 */
export const firebaseConfig = {
  apiKey: "AIzaSyC6ijXmxPc9XkJtEyEzMJuOguTRw7L04Aw",
  authDomain: "wordquest-online.firebaseapp.com",
  databaseURL: "https://wordquest-online-default-rtdb.firebaseio.com",
  projectId: "wordquest-online",
  // Analytics da versão web (jogar.wordquest.com.br): mesma propriedade do app Android.
  measurementId: "G-ZYZ48LXV3C",
  appId: "1:896431008098:web:6258966b3e71359a8d243b",
  /**
   * Chave do site do reCAPTCHA Enterprise (App Check da versão web). Também é pública. Vazia: a
   * versão web segue sem App Check (ver `src/services/appCheck.ts`).
   */
  recaptchaSiteKey: "",
};
/**
 * Na Playgama e na GamePix o modo online fica desligado: o jogo não pode falar com servidores de fora (regras
 * 1.2.1 e 1.2.5 deles; só o Playgama Bridge). Duelo ao vivo, liga, ranking e amigos somem.
 */
export const onlineConfigured =
  firebaseConfig.apiKey !== "" && !isSealedPortal();

/**
 * Client ID OAuth "Aplicativo da Web" que o login Google nativo do Android (Credential Manager) usa
 * como público do ID token. É o "WordQuest servidor" do projeto do Play Games (`wordquest-514901`),
 * e não o do `wordquest-online`: o Google exige que o cliente Android (pacote + SHA-1 da chave da
 * loja) esteja no MESMO projeto do cliente web, e o da chave da Play (30:3E…) já existe no projeto
 * do Play Games (uma combinação pacote + SHA-1 só pode existir em um projeto). Com o cliente do
 * `wordquest-online` o seletor de contas fechava sozinho ("Login cancelado", 20/12/2026).
 * O Firebase aceita o token porque este ID está na lista de clientes externos do provedor Google
 * (Authentication > Método de login > Google). Público por natureza. Vazio: sem botão no Android.
 */
export const googleWebClientId =
  "185387215466-0fg78t1lsm6i9choldaum51uf6rkvboa.apps.googleusercontent.com";
export const WEB_HOST = "jogar.wordquest.com.br";
