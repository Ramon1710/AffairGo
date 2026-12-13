import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';

const { sanitizeProfileForPersistence } = require('../functions/profileSchema');

const callFunction = async (name, payload) => {
  const callable = httpsCallable(functions, name);
  const result = await callable(payload);
  return result.data;
};

export const finalizeRegistrationProfile = async ({ profile }) => callFunction('finalizeRegistrationProfile', {
  profile: sanitizeProfileForPersistence(profile),
});

export const applyUserProfilePatch = async ({ patch }) => callFunction('applyUserProfilePatch', {
  patch: sanitizeProfileForPersistence(patch),
});

export const syncPeerChatState = async ({ targetUserId, action, message = null, unreadCount = null, unreadIncrement = null }) => callFunction('syncPeerChatState', {
  targetUserId,
  action,
  message,
  unreadCount,
  unreadIncrement,
});