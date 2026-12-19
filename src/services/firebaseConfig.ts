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
export const onlineConfigured = firebaseConfig.apiKey !== "";

/**
 * Client ID OAuth do tipo "Aplicativo da Web" do projeto `wordquest-online` (Google Cloud >
 * Credenciais; criado ao ligar o provedor Google no Firebase Auth). Público por natureza: o login
 * Google nativo do Android (Credential Manager) pede o ID token para este cliente. Vazio: o botão do
 * Google não aparece no Android. Configurado em 19/12/2026 (provedor Google ativado pelo dono).
 */
export const googleWebClientId =
  "896431008098-qpqeimapqbou9rf8rrf7q67pvt0j8de0.apps.googleusercontent.com";
/** Domínio do jogo na web, onde o login usa o proxy `/__/auth` (deploy/caddy/jogo.caddy). */
export const WEB_HOST = "jogar.wordquest.com.br";
