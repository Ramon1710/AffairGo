const LEGACY_PROFILE_FIELDS = Object.freeze([
  'preferences', 'taboos', 'penisSize', 'braSize',
  'verifiedMatchesOnly', 'radius',
  'penis_size', 'penisgroesse', 'bra_size', 'bhSize', 'bhGroesse', 'bra', 'cupSize',
  'preference', 'tabus', 'sexualPreferences', 'sexualTaboos',
  'intimatePreferences', 'bodyPreferences',
]);

const FESTIVAL_PROFILE_FIELDS = Object.freeze([
  'musicDescription', 'festivalPreferences', 'festivalNoGos',
]);

const SEARCH_GENDERS = Object.freeze(['männlich', 'weiblich', 'divers']);
const REMOVED_SEARCH_GENDERS = new Set(['paare', 'paar', 'pair', 'pairs', 'couple', 'couples']);
const LEGACY_FIELD_KEYS = new Set(LEGACY_PROFILE_FIELDS.map((field) => field.toLowerCase()));
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function sanitizeProfileForPersistence(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    throw new TypeError('Profil muss ein Objekt sein.');
  }

  const result = { ...profile };
  for (const field of Object.keys(result)) {
    if (LEGACY_FIELD_KEYS.has(field.toLowerCase())) delete result[field];
  }

  for (const field of FESTIVAL_PROFILE_FIELDS) {
    if (!hasOwn(result, field)) continue;
    if (result[field] == null) result[field] = '';
    else if (typeof result[field] === 'string') result[field] = result[field].trim();
    else throw new TypeError(`${field} muss Text sein.`);
  }

  if (hasOwn(result, 'searchGenders')) {
    if (!Array.isArray(result.searchGenders)) throw new TypeError('searchGenders muss eine Liste sein.');
    result.searchGenders = result.searchGenders.reduce((values, entry) => {
      if (typeof entry !== 'string') throw new TypeError('Ungültiger Suchgeschlechtswert.');
      const value = entry.trim().toLowerCase();
      if (REMOVED_SEARCH_GENDERS.has(value)) return values;
      if (!SEARCH_GENDERS.includes(value)) throw new TypeError('Unbekannter Suchgeschlechtswert.');
      if (!values.includes(value)) values.push(value);
      return values;
    }, []);
  }

  return result;
}

module.exports = {
  FESTIVAL_PROFILE_FIELDS,
  LEGACY_PROFILE_FIELDS,
  SEARCH_GENDERS,
  sanitizeProfileForPersistence,
};
