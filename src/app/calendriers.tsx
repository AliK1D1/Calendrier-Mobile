import * as DocumentPicker from "expo-document-picker";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { formatDistanceStrict } from "date-fns";
import { useState } from "react";
import { Alert } from "react-native";

import { ListGroup, ListRow } from "@/components/list";
import { useToast } from "@/components/toast";
import { Toggle } from "@/components/toggle";
import { Body, Button, Card, Chip, ErrorText, Field, Footnote, Heading, Loading, Muted, Notice, Row, Screen, Section } from "@/components/ui";
import {
  type CalendarsView,
  type ConnectorView,
  connectReturnMessage,
  icsConfirmInput,
  icsDoneText,
  parseCalendarsView,
  type Provider,
} from "@/features/calendars";
import { confirmIcs, previewIcsText } from "@/features/ics";
import type { IcsPreview } from "@/lib/import/ics";
import { dateFnsLocale } from "@/lib/i18n/format";
import { ICS_MAX_BYTES } from "@/lib/import/limits";
import { getMyPlaces, getMyProfile } from "@/lib/profile";
import { calendarsAction, fetchCalendars } from "@/services/calendars-api";
import { t } from "@/services/i18n";
import { useAuthed } from "@/services/session";
import { SITE_URL } from "@/services/site";
import { useLoad } from "@/services/use-load";

const tp = t.profile;
const ti = t.schedule.ics;
const ts = tp.subscriptions;

const ago = (at: string | null) =>
  at ? formatDistanceStrict(new Date(at), new Date(), { addSuffix: true, locale: dateFnsLocale("fr") }) : null;

/**
 * « Mes agendas » : tout ce qui remplit l'horaire sans l'entrer à la main, comme sur le site.
 * Fichier .ics (lu sur le téléphone), Google Agenda et Outlook (connexion dans le navigateur
 * intégré, puis retour dans l'app), calendriers abonnés par un lien.
 */
export default function Calendriers() {
  const { supabase, userId } = useAuthed();
  const toast = useToast();
  const { data, error, refreshing, refresh, reload } = useLoad(async () => {
    const [view, places, profile] = await Promise.all([
      fetchCalendars(supabase).then(parseCalendarsView),
      getMyPlaces(supabase, userId),
      getMyProfile(supabase, userId),
    ]);
    const homeId = profile?.home_place_id ?? null;
    return { view, places: places.filter((p) => p.id !== homeId) };
  }, `${userId}:calendriers`);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Import .ics : aperçu, lieu choisi par texte « LOCATION » (nul = maison).
  const [preview, setPreview] = useState<{ preview: IcsPreview; existing: number } | null>(null);
  const [choices, setChoices] = useState<Record<string, string | null>>({});
  const [icsError, setIcsError] = useState<string | null>(null);

  // Ajout d'un calendrier abonné.
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busySub, setBusySub] = useState(true);

  async function run(key: string, body: Record<string, unknown>, ok?: string) {
    setBusy(key);
    setMessage(null);
    const r = await calendarsAction(supabase, body);
    setBusy(null);
    if (!r.ok) {
      setMessage({ ok: false, text: r.error });
      return false;
    }
    const text = r.text ?? ok;
    if (text) toast.show(text);
    void reload();
    return true;
  }

  async function connect(provider: Provider) {
    setBusy(`connect:${provider}`);
    setMessage(null);
    const returnUrl = Linking.createURL("calendriers");
    const r = await calendarsAction(supabase, { action: "connect", provider, returnUrl });
    if (!r.ok || !r.url) {
      setBusy(null);
      setMessage({ ok: false, text: r.ok ? "La connexion n'a pas pu commencer. Réessaie." : r.error });
      return;
    }
    const result = await WebBrowser.openAuthSessionAsync(r.url, returnUrl);
    setBusy(null);
    if (result.type === "success") {
      const back = connectReturnMessage(result.url, provider);
      if (back) setMessage(back);
    }
    void reload();
  }

  function disconnect(provider: Provider) {
    const texts = provider === "google" ? tp.google : tp.outlook;
    Alert.alert(texts.confirmDisconnect, undefined, [
      { text: t.common.cancel, style: "cancel" },
      {
        text: texts.disconnect,
        style: "destructive",
        onPress: () => void run(`disconnect:${provider}`, { action: "disconnect", provider }, texts.disconnected),
      },
    ]);
  }

  async function pickIcs() {
    setIcsError(null);
    setPreview(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["text/calendar", "application/ics", "text/x-vcalendar", "*/*"],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    if (/\.zip$/i.test(asset.name)) {
      setIcsError("Les .zip de Google Agenda ne s'ouvrent pas ici : connecte plutôt Google Agenda plus haut.");
      return;
    }
    if (asset.size != null && asset.size > ICS_MAX_BYTES) return setIcsError(ti.tooBig);
    setBusy("ics");
    try {
      const text = asset.file ? await asset.file.text() : await (await fetch(asset.uri)).text();
      const r = await previewIcsText(supabase, userId, text, asset.size ?? text.length);
      if (!r.ok) return setIcsError(r.error);
      setPreview({ preview: r.preview, existing: r.existingIcs });
      setChoices({});
    } catch {
      setIcsError("Ce fichier est illisible. Choisis un fichier .ics.");
    } finally {
      setBusy(null);
    }
  }

  async function importIcs() {
    if (!preview) return;
    setBusy("ics");
    setIcsError(null);
    const r = await confirmIcs(supabase, userId, icsConfirmInput(preview.preview, choices));
    setBusy(null);
    if (!r.ok) return setIcsError(r.error);
    setPreview(null);
    toast.show(icsDoneText(r));
  }

  async function addSubscription() {
    const ok = await run("sub:add", { action: "subscription.add", url: url.trim(), name: name.trim(), countsAsBusy: busySub });
    if (ok) {
      setUrl("");
      setName("");
      setBusySub(true);
    }
  }

  function removeSubscription(id: string, subName: string) {
    Alert.alert(ts.confirmRemove(subName), undefined, [
      { text: t.common.cancel, style: "cancel" },
      { text: ts.remove, style: "destructive", onPress: () => void run(`sub:${id}`, { action: "subscription.remove", id }) },
    ]);
  }

  const view: CalendarsView | undefined = data?.view;
  const weekly = preview ? preview.preview.blocks.filter((b) => b.weekday != null).length : 0;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <ErrorText>{error}</ErrorText>
      {message && message.ok ? <Notice>{message.text}</Notice> : null}
      {message && !message.ok ? <ErrorText>{message.text}</ErrorText> : null}
      {!data && !error ? <Loading kind="list" /> : null}

      {view ? (
        <>
          {(["google", "outlook"] as const).map((p) => (
            <ConnectorCard
              key={p}
              provider={p}
              c={view[p]}
              busy={busy}
              onConnect={() => void connect(p)}
              onSync={() => void run(`sync:${p}`, { action: "sync", provider: p })}
              onDisconnect={() => disconnect(p)}
            />
          ))}

          <Section>
            <Heading>{ts.title}</Heading>
            <Muted>{ts.description}</Muted>
            {view.subscriptions.length > 0 ? (
              <ListGroup>
                {view.subscriptions.map((s) => (
                  <ListRow
                    key={s.id}
                    icon={s.kind === "outlook" ? "calendar" : "link"}
                    title={s.name || s.source}
                    subtitle={
                      s.lastSyncError
                        ? `${s.lastSyncError}${ts.keepLast(ago(s.lastSyncedAt))}`
                        : ts.lastUpdate(ago(s.lastSyncedAt) ?? ts.notYet) + (s.countsAsBusy ? "" : ` · ${ts.justToSee}`)
                    }
                    onPress={
                      busy
                        ? undefined
                        : () =>
                            Alert.alert(s.name || s.source, undefined, [
                              { text: ts.refresh, onPress: () => void run(`sub:${s.id}`, { action: "subscription.sync", id: s.id }) },
                              {
                                text: s.countsAsBusy ? ts.busyNo : ts.busyYes,
                                onPress: () =>
                                  void run(
                                    `sub:${s.id}`,
                                    { action: "subscription.busy", id: s.id, countsAsBusy: !s.countsAsBusy },
                                    ts.done,
                                  ),
                              },
                              { text: ts.remove, style: "destructive", onPress: () => removeSubscription(s.id, s.name || s.source) },
                              { text: t.common.cancel, style: "cancel" },
                            ])
                    }
                  />
                ))}
              </ListGroup>
            ) : null}
            {view.subscriptions.length >= view.maxSubscriptions ? (
              <Footnote>{ts.full(view.maxSubscriptions)}</Footnote>
            ) : (
              <Card>
                <Body bold>{ts.addByLink}</Body>
                <Field
                  label={ts.link}
                  value={url}
                  onChangeText={setUrl}
                  placeholder={ts.linkPlaceholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  maxLength={3000}
                  hint={ts.linkHint}
                />
                <Field label={ts.name} value={name} onChangeText={setName} placeholder={ts.namePlaceholder} maxLength={200} />
                <Row nowrap>
                  <Body>{ts.countsAsBusy}</Body>
                  <Toggle value={busySub} onValueChange={setBusySub} accessibilityLabel={ts.countsAsBusy} />
                </Row>
                <Footnote>{busySub ? `${ts.busyYes}${ts.busyYesHint}` : `${ts.busyNo}${ts.busyNoHint}`}</Footnote>
                <Button
                  label={busy === "sub:add" ? ts.oneMoment : ts.add}
                  busy={busy === "sub:add"}
                  disabled={!!busy || !url.trim()}
                  onPress={() => void addSubscription()}
                />
              </Card>
            )}
            <Footnote>{ts.footer}</Footnote>
          </Section>
        </>
      ) : null}

      <Section>
        <Heading>{ti.fileQ}</Heading>
        <Muted>{"Exporte ton horaire en fichier calendrier (.ics), puis choisis-le ici. C'est une copie : refais l'import si ton horaire change. Tu verras un aperçu avant que quoi que ce soit soit enregistré."}</Muted>
        {!preview ? (
          <Button icon="importFile" label={busy === "ics" ? ti.reading : ti.pickFile} busy={busy === "ics"} disabled={!!busy} onPress={() => void pickIcs()} />
        ) : (
          <Card>
            <Body bold>{ti.detected(preview.preview.blocks.length, weekly, preview.preview.blocks.length - weekly)}</Body>
            {preview.existing > 0 ? <Muted>{ti.willReplace(preview.existing)}</Muted> : null}
            {preview.preview.warnings.map((w) => (
              <Footnote key={w}>{w}</Footnote>
            ))}
            {preview.preview.locations.length > 0 ? (
              <>
                <Body bold>{ti.fileLocations}</Body>
                <Footnote>{"Associe chaque lieu du fichier à un de tes lieux (sinon : la maison). Pour un nouveau lieu, ajoute-le d'abord dans Mes lieux."}</Footnote>
                {preview.preview.locations.map((loc) => (
                  <Section key={loc}>
                    <Body>{loc}</Body>
                    <Row>
                      <Chip label={ti.home} selected={!choices[loc]} onPress={() => setChoices({ ...choices, [loc]: null })} />
                      {(data?.places ?? []).map((p) => (
                        <Chip key={p.id} label={p.name} selected={choices[loc] === p.id} onPress={() => setChoices({ ...choices, [loc]: p.id })} />
                      ))}
                    </Row>
                  </Section>
                ))}
              </>
            ) : null}
            <ErrorText>{icsError}</ErrorText>
            <Row nowrap>
              <Button variant="secondary" label={ti.otherFile} disabled={!!busy} onPress={() => void pickIcs()} />
              <Button
                label={busy === "ics" ? ti.importing : ti.importN(preview.preview.blocks.length)}
                busy={busy === "ics"}
                disabled={!!busy}
                onPress={() => void importIcs()}
              />
            </Row>
          </Card>
        )}
        {!preview ? <ErrorText>{icsError}</ErrorText> : null}
      </Section>

      <ListGroup footer="Choisir quels agendas Google ou Outlook lire, et le lieu de chaque événement : sur le site, pour l'instant.">
        <ListRow icon="external" title="Ouvrir mon profil sur le site" chevron={false} onPress={() => void WebBrowser.openBrowserAsync(`${SITE_URL}/profil#google`)} />
      </ListGroup>
    </Screen>
  );
}

function ConnectorCard({
  provider,
  c,
  busy,
  onConnect,
  onSync,
  onDisconnect,
}: {
  provider: Provider;
  c: ConnectorView;
  busy: string | null;
  onConnect: () => void;
  onSync: () => void;
  onDisconnect: () => void;
}) {
  const texts = provider === "google" ? tp.google : tp.outlook;
  return (
    <Section>
      <Heading>{texts.title}</Heading>
      {!c.connected ? <Muted>{texts.description}</Muted> : null}
      {!c.configured && !c.connected ? (
        <Footnote>{texts.notConfigured}</Footnote>
      ) : c.connected ? (
        <ListGroup>
          <ListRow icon="person" title={c.accountEmail} subtitle={c.detail} />
          <ListRow
            icon="refresh"
            title={busy === `sync:${provider}` ? texts.oneMoment : texts.refreshNow}
            subtitle={c.lastSyncError ? c.lastSyncError : `${texts.lastSync} : ${ago(c.lastSyncedAt) ?? texts.notYet}`}
            onPress={busy ? undefined : onSync}
          />
          <ListRow icon="key" title={texts.reconnect} onPress={busy ? undefined : onConnect} />
          <ListRow icon="close" title={texts.disconnect} destructive onPress={busy ? undefined : onDisconnect} />
        </ListGroup>
      ) : (
        <Button
          icon="calendar"
          label={busy === `connect:${provider}` ? texts.oneMoment : texts.connect}
          busy={busy === `connect:${provider}`}
          disabled={!!busy}
          onPress={onConnect}
        />
      )}
    </Section>
  );
}
