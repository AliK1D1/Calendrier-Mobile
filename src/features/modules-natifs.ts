/**
 * Modules natifs absents d'Expo Go (expo-maps, @expo/ui…) : on ne charge le code qui en dépend
 * que s'ils sont là, sinon on garde une solution de repli. Importer ce code sans le module
 * lancerait une erreur dès l'ouverture de l'écran.
 */
export function avecModuleNatif<T>(present: boolean, charger: () => T, repli: T): T {
  return present ? charger() : repli;
}
