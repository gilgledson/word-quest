package br.com.wordquest.game;

import android.os.CancellationSignal;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

/**
 * Login com Google pelo Credential Manager (o fluxo atual recomendado pelo Google para Android; as
 * APIs antigas de Google Sign-In foram descontinuadas). Devolve só o ID token do Google para o
 * JavaScript, que o entrega ao Firebase Auth (`GoogleAuthProvider.credential`): quem confere o token
 * é o servidor do Firebase. Nada de OAuth dentro da WebView. Não toca no Google Play Games.
 *
 * Erros para o JS (código): "cancelled" (o jogador fechou), "no_credentials" (nenhuma conta Google
 * no aparelho), "offline", "failed".
 */
@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignInPlugin extends Plugin {
  private final Executor executor = Executors.newSingleThreadExecutor();

  @PluginMethod
  public void idToken(PluginCall call) {
    String clientId = call.getString("serverClientId", "");
    if (clientId == null || clientId.isEmpty()) {
      call.reject("sem client id", "failed");
      return;
    }
    if (getActivity() == null) {
      call.reject("sem tela", "failed");
      return;
    }
    // "Fazer login com o Google" (botão): sempre deixa escolher a conta, inclusive outra.
    GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(clientId).build();
    GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
    CredentialManager manager = CredentialManager.create(getContext());
    manager.getCredentialAsync(
      getActivity(),
      request,
      new CancellationSignal(),
      executor,
      new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
        @Override
        public void onResult(GetCredentialResponse result) {
          Credential credential = result.getCredential();
          if (
            credential instanceof CustomCredential &&
            GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())
          ) {
            try {
              GoogleIdTokenCredential google = GoogleIdTokenCredential.createFrom(credential.getData());
              JSObject out = new JSObject();
              out.put("idToken", google.getIdToken());
              call.resolve(out);
            } catch (Exception e) {
              call.reject("credencial inválida", "failed");
            }
            return;
          }
          call.reject("credencial inesperada", "failed");
        }

        @Override
        public void onError(GetCredentialException e) {
          if (e instanceof GetCredentialCancellationException) {
            call.reject("cancelado", "cancelled");
          } else if (e instanceof NoCredentialException) {
            call.reject("sem conta Google", "no_credentials");
          } else if (e.getType() != null && e.getType().contains("INTERRUPTED")) {
            call.reject("sem conexão", "offline");
          } else {
            call.reject("falhou", "failed");
          }
        }
      }
    );
  }

  /** Esquece a conta escolhida (a próxima vez pergunta de novo). Nunca falha. */
  @PluginMethod
  public void signOut(PluginCall call) {
    CredentialManager manager = CredentialManager.create(getContext());
    manager.clearCredentialStateAsync(
      new ClearCredentialStateRequest(),
      new CancellationSignal(),
      executor,
      new CredentialManagerCallback<Void, ClearCredentialException>() {
        @Override
        public void onResult(Void result) {
          call.resolve();
        }

        @Override
        public void onError(ClearCredentialException e) {
          call.resolve();
        }
      }
    );
  }
}
