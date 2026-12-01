// Bridge to the Android app's Google sign-in (android/app/src/main/java/.../GoogleAuthPlugin.java).
import { registerPlugin } from '@capacitor/core';

export interface NativeToken {
  email: string;
  accessToken: string;
}

export interface GoogleAuthPlugin {
  /** Google's account sheet, then the Drive permission screen the first time. */
  signIn(opts: { serverClientId: string }): Promise<NativeToken>;
  /** A fresh access token for the signed-in account. With interactive=false no screen is ever shown. */
  getToken(opts: { interactive: boolean }): Promise<NativeToken>;
  /** Forget a token Google rejected. */
  clearToken(opts: { token: string }): Promise<void>;
  /** Forget the account on this device (access is not revoked). */
  signOut(): Promise<void>;
  /** Google's file picker in Android's sign-in sheet. Comma-separated fileIds / mimeTypes narrow the list. */
  pickFiles(opts: { fileIds?: string; mimeTypes?: string; multiple?: boolean }): Promise<{ fileIds: string[] }>;
}

export const NativeGoogleAuth = registerPlugin<GoogleAuthPlugin>('GoogleAuth');
