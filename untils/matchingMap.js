export const buildSwipeDeckProfiles = (profiles = [], dismissedProfileIds = []) => {
  const dismissedIds = new Set(Array.isArray(dismissedProfileIds)
    ? dismissedProfileIds.filter((entry) => typeof entry === 'string' && entry.trim())
    : []);

  return profiles.filter((profile) => !dismissedIds.has(profile?.id));
};
