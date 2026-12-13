import { auth } from './firebase';

export type AcceptInviteResult = {
  success: true;
  uid: string;
  role: string;
  teamIds: string[];
  name: string;
};

/**
 * Accept a pending invitation via the privileged Cloud Function.
 * Role and teamIds are taken from the invite document server-side —
 * the client cannot self-assign them.
 *
 * Wire this into App.tsx handleAcceptInviteConfirm in place of the
 * direct Firestore setDoc/deleteDoc path.
 */
export async function acceptInvite(params: {
  inviteId: string;
  name: string;
}): Promise<AcceptInviteResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to accept an invitation.');
  }

  const token = await user.getIdToken();
  const res = await fetch('/api/accept-invite', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      inviteId: params.inviteId,
      name: params.name.trim(),
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Accept invite failed (${res.status})`);
  }
  return data as AcceptInviteResult;
}
