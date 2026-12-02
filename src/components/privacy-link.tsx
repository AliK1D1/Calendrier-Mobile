import * as WebBrowser from "expo-web-browser";
import { Pressable, Text } from "react-native";

import { t } from "@/services/i18n";
import { PRIVACY_URL } from "@/services/site";
import { type } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

/** Petit lien « Politique de confidentialité » sous Connexion et Inscription (navigateur intégré). */
export function PrivacyLink() {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={12}
      onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_URL)}
      style={{ alignSelf: "center" }}
    >
      <Text style={[type.footnote, { color: c.muted, textDecorationLine: "underline" }]}>{t.auth.privacyLink}</Text>
    </Pressable>
  );
}
