import { onSupabaseAuthStateChanged, supabaseAuth, supabaseAuthClient, supabaseRequest } from './supabase';
import type { SupabaseUser } from './supabase';

// Compatibility exports keep existing NEXORIS modules stable while the data layer is migrated.
export const db = {};
export const auth = supabaseAuthClient;
export const OperationType = {
  CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write',
} as const;
export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];
export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: { userId?: string | null; email?: string | null; emailVerified?: boolean | null };
}
export function handleFirestoreError(error: unknown, operationType: OperationTypeValue, path: string | null): never {
  const detail: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: { userId: auth.currentUser?.uid, email: auth.currentUser?.email, emailVerified: auth.currentUser?.emailVerified },
  };
  console.error('Data Error:', JSON.stringify(detail));
  throw new Error(JSON.stringify(detail));
}
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await supabaseRequest('/auth/v1/settings');
    return true;
  } catch (error) {
    console.error('Supabase connection check failed:', error);
    return false;
  }
}
export function onAuthStateChanged(_auth: unknown, callback: (user: SupabaseUser | null) => void) {
  return onSupabaseAuthStateChanged(callback);
}
export async function isGoogleProviderEnabled(): Promise<boolean> {
  const settings = await supabaseRequest<any>('/auth/v1/settings');
  return settings?.external?.google === true;
}
export async function signInWithGoogle() {
  return supabaseAuth.signInWithGoogle();
}
export async function signUpWithEmail(email: string, password: string) {
  return supabaseAuth.signUp(email, password, window.location.origin);
}
export async function signInWithEmail(email: string, password: string) {
  return supabaseAuth.signIn(email, password);
}
export async function resetUserPassword(email: string) {
  return supabaseAuth.resetPassword(email, window.location.origin);
}
export async function resendVerificationEmail(emailOverride?: string) {
  const email = emailOverride || auth.currentUser?.email;
  if (!email) throw new Error('Email address is required.');
  return supabaseAuth.resendVerificationEmail(email);
}
export async function signOutUser() {
  return supabaseAuth.signOut();
}
