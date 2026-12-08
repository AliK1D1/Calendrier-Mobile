import { useState } from "react";
import { KeyboardAvoidingView, Platform } from "react-native";

import { Button, Card, ErrorText, Field, Muted, Notice, Screen } from "@/components/ui";
import { normalizeEmail, resetErrorCode, resetPasswordRedirect } from "@/features/auth";
import { isPlausibleEmail } from "@/lib/auth/paths";
import { t } from "@/services/i18n";
import { useSession } from "@/services/session";
import { SITE_URL } from "@/services/site";
import { space } from "@/theme/colors";

const tr = t.auth.reset;

/**
 * « Mot de passe oublié » : Supabase envoie un lien par courriel. Le lien ouvre le site
 * (/connexion/nouveau), où l'on choisit le nouveau mot de passe ; on revient ensuite se
 * connecter ici. Même réponse qu'un compte existe ou non.
 */
export default function MotDePasseOublie() {
  const { supabase } = useSession();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!supabase) return setError(t.auth.errors.config);
    const mail = normalizeEmail(email);
    if (!isPlausibleEmail(mail)) return setError(tr.errors.courriel);
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: resetPasswordRedirect(SITE_URL) });
      const code = resetErrorCode(err);
      if (code) setError(tr.errors[code]);
      else setSent(true);
    } catch {
      setError(tr.errors.echec);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <Card style={{ gap: space.md }}>
          <Muted>{tr.description}</Muted>
          {sent ? (
            <Notice>{tr.sent}</Notice>
          ) : (
            <>
              <Field
                label={t.auth.email}
                placeholder={t.auth.emailPlaceholder}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                inputMode="email"
                onSubmitEditing={() => void send()}
                returnKeyType="send"
              />
              <ErrorText>{error}</ErrorText>
              <Button label={tr.send} onPress={() => void send()} busy={busy} disabled={busy} />
            </>
          )}
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}
