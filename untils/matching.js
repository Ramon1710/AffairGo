const DEFAULT_PRESENCE_STALE_AFTER_MS = 10 * 60 * 1000;
const VALID_GENDERS = new Set(['männlich', 'weiblich', 'divers']);

const isPresenceFresh = (value, staleAfterMs = DEFAULT_PRESENCE_STALE_AFTER_MS) => {
  const timestamp = typeof value?.toMillis === 'function' ? value.toMillis() : new Date(value || 0).getTime();
  return Number.isFinite(timestamp) && Date.now() - timestamp <= staleAfterMs;
};

const normalizedGender = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const acceptsGender = (profile, gender) => VALID_GENDERS.has(gender)
  && Array.isArray(profile.searchGenders)
  && profile.searchGenders.some((value) => normalizedGender(value) === gender);

const isAgeWithinRange = (age, min, max) => {
  if ([age, min, max].some((value) => value === '' || value == null)) return false;
  const [number, minimum, maximum] = [age, min, max].map(Number);
  return [number, minimum, maximum].every(Number.isFinite)
    && minimum <= number && number <= maximum;
};

const getMatchEligibility = (source = {}, target = {}) => {
  const sourceAgeInTargetRange = isAgeWithinRange(source.age, target.searchAgeMin, target.searchAgeMax);
  const targetAgeInSourceRange = isAgeWithinRange(target.age, source.searchAgeMin, source.searchAgeMax);
  const ageCompatible = sourceAgeInTargetRange && targetAgeInSourceRange;
  const genderCompatible = acceptsGender(source, normalizedGender(target.gender))
    && acceptsGender(target, normalizedGender(source.gender));
  const reasons = [];
  if (!ageCompatible) reasons.push('age_not_compatible');
  if (!genderCompatible) reasons.push('gender_not_compatible');
  return {
    isEligible: ageCompatible && genderCompatible,
    isMatchEligible: ageCompatible && genderCompatible,
    sourceAgeInTargetRange,
    targetAgeInSourceRange,
    ageCompatible,
    genderCompatible,
    reasons,
  };
};

const isAllowedMatchedProfile = (source = {}, target = {}) => {
  if (!source.id || !target.id || source.id === target.id) return false;
  if (source.isAdmin || source.role === 'admin' || target.isAdmin || target.role === 'admin') return false;
  if (source.accountDeletionRequestedAt || target.accountDeletionRequestedAt) return false;
  if (source.moderationState === 'restricted' || target.moderationState === 'restricted') return false;
  return !(Array.isArray(source.dismissedProfileIds) && source.dismissedProfileIds.includes(target.id))
    && !(Array.isArray(target.dismissedProfileIds) && target.dismissedProfileIds.includes(source.id));
};

const buildMatchedProfiles = (source = {}, chats = [], users = [], options = {}) => {
  const userMap = new Map(users.map((user) => [user.id, user]));
  const seen = new Set();
  return chats
    .filter((chat) => chat?.match && typeof chat.userId === 'string')
    .map((chat) => userMap.get(chat.userId))
    .filter((profile) => {
      if (!profile || seen.has(profile.id) || !isAllowedMatchedProfile(source, profile)) return false;
      seen.add(profile.id);
      return true;
    })
    .map((profile) => ({
      ...profile,
      online: Boolean(profile.online) && isPresenceFresh(profile.lastLiveSyncAt, options.locationStaleAfterMs),
    }))
    .sort((left, right) => String(left.nickname || '').localeCompare(String(right.nickname || ''), 'de-DE'));
};

export { DEFAULT_PRESENCE_STALE_AFTER_MS, buildMatchedProfiles, getMatchEligibility, isAllowedMatchedProfile, isPresenceFresh };
