package io.github.mohibur11.fairshare;

import android.accounts.Account;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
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
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * Google sign-in for the Android app. FairShare has no server: the app calls Google Drive and Sheets with the user's
 * own short-lived access token, exactly like the website. Android's sign-in renews that token without any screen
 * once the user has agreed, so the app never needs the website's "Continue" banner.
 *
 * - signIn: Google's account sheet (Credential Manager), then the Drive permission screen the first time.
 * - getToken: a fresh access token for the saved account; with interactive=false it never shows a screen.
 * - clearToken: forget a token Google rejected, so the next getToken fetches a new one.
 * - pickFiles: Google's file picker in Android's sign-in sheet, to open groups other people shared.
 * - signOut: forget the account on this device. Access is NOT revoked: revoking would also drop the groups
 *   (sheets) the user opened with Google's file picker.
 */
@CapacitorPlugin(name = "GoogleAuth")
public class GoogleAuthPlugin extends Plugin {

    static final String DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
    static final String DRIVE_APPDATA = "https://www.googleapis.com/auth/drive.appdata";
    private static final List<Scope> SCOPES = Arrays.asList(
        new Scope(DRIVE_FILE),
        new Scope(DRIVE_APPDATA),
        new Scope("openid"),
        new Scope("email"),
        new Scope("profile")
    );
    private static final String PREFS = "fairshare.auth";
    private static final String EMAIL = "email";

    private ActivityResultLauncher<IntentSenderRequest> consentLauncher;
    private PluginCall consentCall;
    private String consentEmail;
    private ActivityResultLauncher<IntentSenderRequest> pickerLauncher;
    private PluginCall pickerCall;
    private String pickerEmail;
    private boolean pickerConsent;
    /** Whether Google shows its picker on this phone only with the "Allow access" prompt (learnt on first use). */
    private static final String PICKER_NEEDS_CONSENT = "pickerNeedsConsent";

    @Override
    public void load() {
        // Registered while the activity is being created, as Android requires.
        consentLauncher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
        pickerLauncher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onPicked);
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        String serverClientId = call.getString("serverClientId");
        if (serverClientId == null || serverClientId.isEmpty()) {
            call.reject("FairShare is not configured (no Google client ID).", "not_configured");
            return;
        }
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(serverClientId).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        CredentialManager.create(getContext()).getCredentialAsync(
            getActivity(),
            request,
            new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    Credential credential = response.getCredential();
                    if (credential instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                        // The ID of a Google credential is the account's email address.
                        String email = GoogleIdTokenCredential.createFrom(credential.getData()).getId();
                        authorize(call, email, true);
                    } else {
                        call.reject("Google returned an unexpected kind of sign-in.", "signin_failed");
                    }
                }

                @Override
                public void onError(GetCredentialException e) {
                    if (e instanceof GetCredentialCancellationException) call.reject("Sign-in was cancelled.", "cancelled");
                    else call.reject(e.getMessage() != null ? e.getMessage() : "Google sign-in failed.", "signin_failed");
                }
            }
        );
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        String email = prefs().getString(EMAIL, null);
        if (email == null) {
            call.reject("Not signed in.", "signin_required");
            return;
        }
        authorize(call, email, Boolean.TRUE.equals(call.getBoolean("interactive", false)));
    }

    @PluginMethod
    public void clearToken(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.isEmpty()) {
            call.resolve();
            return;
        }
        Identity.getAuthorizationClient(getContext())
            .clearToken(ClearTokenRequest.builder().setToken(token).build())
            .addOnCompleteListener((task) -> call.resolve());
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        prefs().edit().remove(EMAIL).apply();
        CredentialManager.create(getContext()).clearCredentialStateAsync(
            new ClearCredentialStateRequest(),
            new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<Void, ClearCredentialException>() {
                @Override
                public void onResult(Void unused) {
                    call.resolve();
                }

                @Override
                public void onError(ClearCredentialException e) {
                    call.resolve();
                }
            }
        );
    }

    /**
     * Google's file picker, shown by Android's own Google sign-in sheet (no browser). With drive.file, FairShare can
     * open a sheet someone shared only after the user selects it once; selecting it here grants that for this Google
     * project, so the app's normal token can then open it.
     * Options: fileIds (comma-separated: show only these), mimeTypes (comma-separated), multiple.
     * Resolves { fileIds: [...] } (empty if nothing was selected).
     *
     * Google's docs ask for the consent prompt, which shows "Allow access" before the picker every time. So the first
     * try is without it; if Google then skips the picker (access was granted already), it asks again with the prompt,
     * and remembers that on this phone so later picks don't take the detour.
     */
    @PluginMethod
    public void pickFiles(PluginCall call) {
        String email = prefs().getString(EMAIL, null);
        if (email == null) {
            call.reject("Not signed in.", "signin_required");
            return;
        }
        startPicker(call, email, prefs().getBoolean(PICKER_NEEDS_CONSENT, false));
    }

    private void startPicker(PluginCall call, String email, boolean consent) {
        AuthorizationRequest.Builder builder = AuthorizationRequest.builder()
            // Google allows the picker only with drive.file, on its own.
            .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_FILE)))
            .setAccount(new Account(email, "com.google"))
            .setOptOutIncludingGrantedScopes(true)
            .addResourceParameter(AuthorizationRequest.ResourceParameter.PICKER_OAUTH_TRIGGER, "true");
        if (consent) builder.setPrompt(AuthorizationRequest.Prompt.CONSENT);
        String fileIds = call.getString("fileIds");
        if (fileIds != null && !fileIds.isEmpty())
            builder.addResourceParameter(AuthorizationRequest.ResourceParameter.PICKER_FILE_IDS, fileIds);
        String mimeTypes = call.getString("mimeTypes");
        if (mimeTypes != null && !mimeTypes.isEmpty())
            builder.addResourceParameter(AuthorizationRequest.ResourceParameter.PICKER_MIMETYPES, mimeTypes);
        if (Boolean.TRUE.equals(call.getBoolean("multiple", false)))
            builder.addResourceParameter(AuthorizationRequest.ResourceParameter.PICKER_ALLOW_MULTIPLE, "true");
        Identity.getAuthorizationClient(getActivity())
            .authorize(builder.build())
            .addOnSuccessListener((result) -> {
                if (result.hasResolution() && result.getPendingIntent() != null) {
                    pickerCall = call;
                    pickerEmail = email;
                    pickerConsent = consent;
                    pickerLauncher.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
                } else {
                    finishPicker(call, email, consent, result);
                }
            })
            .addOnFailureListener((e) -> {
                if (!consent) retryWithConsent(call, email);
                else call.reject(e.getMessage() != null ? e.getMessage() : "Google's file picker didn't open.", "picker_failed");
            });
    }

    private void retryWithConsent(PluginCall call, String email) {
        prefs().edit().putBoolean(PICKER_NEEDS_CONSENT, true).apply();
        startPicker(call, email, true);
    }

    private void onPicked(ActivityResult activityResult) {
        PluginCall call = pickerCall;
        String email = pickerEmail;
        boolean consent = pickerConsent;
        pickerCall = null;
        pickerEmail = null;
        if (call == null) return;
        if (activityResult.getResultCode() != Activity.RESULT_OK) {
            call.reject("Cancelled.", "cancelled");
            return;
        }
        try {
            finishPicker(call, email, consent, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(activityResult.getData()));
        } catch (ApiException e) {
            if (!consent) retryWithConsent(call, email);
            else call.reject(e.getMessage() != null ? e.getMessage() : "Google's file picker failed.", "picker_failed");
        }
    }

    private void finishPicker(PluginCall call, String email, boolean consent, AuthorizationResult result) {
        Bundle params = result.getTokenResponseParams();
        boolean pickerShown = params != null && params.containsKey("picked_file_ids");
        if (!consent) {
            // No answer from the picker means Google skipped it: ask again the way its docs say.
            if (!pickerShown) {
                retryWithConsent(call, email);
                return;
            }
            prefs().edit().putBoolean(PICKER_NEEDS_CONSENT, false).apply();
        }
        resolvePicked(call, params);
    }

    /** Google returns the selection as "picked_file_ids" (comma-separated) next to the token, which isn't needed. */
    private void resolvePicked(PluginCall call, Bundle params) {
        Object picked = params == null ? null : params.get("picked_file_ids");
        List<String> ids = new ArrayList<>();
        if (picked instanceof String) ids.addAll(Arrays.asList(((String) picked).split(",")));
        else if (picked instanceof String[]) ids.addAll(Arrays.asList((String[]) picked));
        else if (picked instanceof List) for (Object o : (List<?>) picked) ids.add(String.valueOf(o));
        if (picked == null) Log.w("FairShare", "Picker returned no picked_file_ids; keys: " + (params == null ? "none" : params.keySet()));
        JSArray out = new JSArray();
        for (String id : ids) if (!id.trim().isEmpty()) out.put(id.trim());
        JSObject res = new JSObject();
        res.put("fileIds", out);
        call.resolve(res);
    }

    /** Ask Google for Drive access for `email`. Shows the permission screen only if needed and allowed. */
    private void authorize(PluginCall call, String email, boolean interactive) {
        Activity activity = getActivity();
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(SCOPES)
            .setAccount(new Account(email, "com.google"))
            .build();
        Identity.getAuthorizationClient(activity)
            .authorize(request)
            .addOnSuccessListener((result) -> {
                if (!result.hasResolution()) {
                    resolveToken(call, email, result);
                } else if (!interactive || result.getPendingIntent() == null) {
                    call.reject("Google needs you to confirm access.", "interaction_required");
                } else {
                    consentCall = call;
                    consentEmail = email;
                    consentLauncher.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
                }
            })
            .addOnFailureListener((e) -> call.reject(e.getMessage() != null ? e.getMessage() : "Google sign-in failed.", "authorize_failed"));
    }

    private void onConsent(ActivityResult activityResult) {
        PluginCall call = consentCall;
        String email = consentEmail;
        consentCall = null;
        consentEmail = null;
        if (call == null) return;
        if (activityResult.getResultCode() != Activity.RESULT_OK) {
            call.reject("Sign-in was cancelled.", "cancelled");
            return;
        }
        try {
            AuthorizationResult result = Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(activityResult.getData());
            resolveToken(call, email, result);
        } catch (ApiException e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Google sign-in failed.", "authorize_failed");
        }
    }

    private void resolveToken(PluginCall call, String email, AuthorizationResult result) {
        List<String> granted = result.getGrantedScopes();
        if (granted == null || !granted.contains(DRIVE_FILE) || !granted.contains(DRIVE_APPDATA)) {
            call.reject("FairShare needs both Google Drive permissions.", "missing_scopes");
            return;
        }
        String token = result.getAccessToken();
        if (token == null) {
            call.reject("Google didn't return an access token.", "authorize_failed");
            return;
        }
        prefs().edit().putString(EMAIL, email).apply();
        JSObject out = new JSObject();
        out.put("email", email);
        out.put("accessToken", token);
        call.resolve(out);
    }
}
