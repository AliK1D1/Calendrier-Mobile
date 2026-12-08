import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Platform, Share } from "react-native";

import { Avatar, AvatarStack } from "@/components/avatar";
import { icons } from "@/components/icons";
import { ListGroup, ListRow } from "@/components/list";

import { FreeNow } from "@/components/free-now";
import { MeetupFinder } from "@/components/meetup-finder";
import { Reveal } from "@/components/motion";
import { PlaceMap } from "@/components/place-map";
import { useToast } from "@/components/toast";
import { ProposeSheet } from "@/components/propose-sheet";
import { ReportSheet } from "@/components/report-sheet";

import { PlanCard } from "@/components/plan-card";
import { Badge, Body, Button, Card, EmptyState, ErrorText, Field, Fill, Footnote, Heading, Loading, Muted, Notice, Row, Screen, Section } from "@/components/ui";
import { getGroupDetail } from "@/lib/groups/queries";
import { inviteUrl } from "@/lib/groups/validation";
import type { ProposalView } from "@/lib/meetups/search";
import { defaultFreeSlot } from "@/lib/plans/validation";
import { loadPlans } from "@/lib/plans/queries";
import { locale, t } from "@/services/i18n";
import { useAuthed } from "@/services/session";
import { SITE_URL } from "@/services/site";
import { useLoad } from "@/services/use-load";
import { leaveGroup, regenerateInviteCode, removeMember } from "@/features/actions";
import { draftFromFreeNow, draftFromProposal, type ProposeDraft } from "@/features/propose";
import type { GroupMember } from "@/lib/groups/queries";
import { reverseName } from "@/features/geocode";
import { addGroupFavorite } from "@/features/settings";
import type { FreeNowMatchView } from "@/lib/meetups/freeNow";
import { space } from "@/theme/colors";

const tg = t.groups;

/** Un groupe : inviter, plans à venir, « Quand on peut se voir », proposer un moment, membres. */
export default function Groupe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { supabase, userId } = useAuthed();
  const { data, error, refreshing, refresh, reload } = useLoad(async () => {
    const [group, plans] = await Promise.all([
      getGroupDetail(supabase, id, userId),
      loadPlans(supabase, userId, new Date(), { groupId: id, locale }),
    ]);
    if (!plans.ok) throw new Error(plans.error);
    return { group, plans: plans.views.filter((p) => p.state === "upcoming") };
  }, `${userId}:${id}`, "groupe");

  const group = data?.group;
  // Code remplacé (« Nouveau lien ») : affiché tout de suite, avant le rechargement.
  const [newCode, setNewCode] = useState<string | null>(null);
  const link = group ? inviteUrl(SITE_URL, newCode ?? group.inviteCode) : null;
  const [reporting, setReporting] = useState<GroupMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ProposeDraft | null>(null);
  const [extraPlace, setExtraPlace] = useState<{ id: string; name: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // Lieu favori à ajouter : point touché sur la carte (iPhone) et son nom.
  const [fav, setFav] = useState<{ lat: number; lng: number; name: string; touched: boolean } | null>(null);
  const [favBusy, setFavBusy] = useState(false);
  const [favError, setFavError] = useState<string | null>(null);
  const toast = useToast();

  function pickFavorite(lat: number, lng: number) {
    setFavError(null);
    setFav((f) => ({ lat, lng, name: f?.touched ? f.name : "", touched: f?.touched ?? false }));
    // Nom proposé (café, parc, adresse) si on ne l'a pas déjà écrit.
    void reverseName(lat, lng).then((name) => {
      if (name) setFav((f) => (f && !f.touched && f.lat === lat && f.lng === lng ? { ...f, name } : f));
    });
  }

  async function saveFavorite() {
    if (!group || !fav) return;
    setFavBusy(true);
    const name = fav.name.trim();
    const r = await addGroupFavorite(supabase, userId, group.id, { name, lat: fav.lat, lng: fav.lng });
    setFavBusy(false);
    if (!r.ok) return setFavError(r.error);
    setFav(null);
    toast.show(tg.favoriteAdded(name));
    void reload();
  }

  const places = group ? group.favorites.map((f) => ({ id: f.id, name: f.name })) : [];
  if (extraPlace && !places.some((p) => p.id === extraPlace.id)) places.unshift(extraPlace);

  function proposeFromSlot(p: ProposalView, participantIds: string[]) {
    if (!group) return;
    setExtraPlace(p.placeId && p.placeName ? { id: p.placeId, name: p.placeName } : null);
    setDraft(
      draftFromProposal(p, {
        groupId: group.id,
        memberIds: group.members.map((m) => m.userId),
        participantIds,
        defaultTitle: t.plans.defaultTitle,
        callTitle: tg.callTitle,
        callLocation: tg.callLocation,
      }),
    );
  }

  function proposeFromFreeNow(m: FreeNowMatchView) {
    if (!group) return;
    setExtraPlace(m.placeId && m.placeName ? { id: m.placeId, name: m.placeName } : null);
    setDraft(
      draftFromFreeNow(m, {
        groupId: group.id,
        userId,
        defaultTitle: t.plans.defaultTitle,
        callTitle: tg.callTitle,
        callLocation: tg.callLocation,
      }),
    );
  }

  function proposeFree() {
    if (!group) return;
    setExtraPlace(null);
    setDraft({
      groupId: group.id,
      title: t.plans.defaultTitle,
      ...defaultFreeSlot(new Date()),
      durationMinutes: 120,
      placeId: group.favorites[0]?.id ?? null,
      location: "",
      inviteeIds: null,
      repeat: null,
    });
  }

  const share = () => {
    if (group && link) void Share.share({ message: `${tg.shareText(group.name)} : ${link}` });
  };

  const alone = group ? group.members.length <= 1 : false;
  const memberNames = group ? group.members.map((m) => m.displayName) : [];
  const isAdmin = group ? group.members.some((m) => m.userId === userId && m.role === "admin") : false;

  /** Lance une action de groupe ; message d'erreur ou de succès en bas de l'écran. */
  async function act(run: () => Promise<{ ok: true } | { ok: false; error: string }>, ok: string, after?: () => void) {
    setBusy(true);
    const r = await run();
    setBusy(false);
    if (!r.ok) return Alert.alert(r.error);
    toast.show(ok);
    if (after) after();
    else void reload();
  }

  function confirmLeave() {
    if (!group) return;
    const admins = group.members.filter((m) => m.role === "admin");
    const others = group.members.filter((m) => m.userId !== userId);
    const warning =
      others.length === 0 ? tg.leaveAlone : isAdmin && admins.length === 1 ? tg.leaveNewAdmin(others[0].displayName) : "";
    Alert.alert(tg.confirmLeave(group.name, warning), undefined, [
      { text: t.common.cancel, style: "cancel" },
      {
        text: tg.leave,
        style: "destructive",
        onPress: () => void act(() => leaveGroup(supabase, userId, group.id), tg.left, () => router.back()),
      },
    ]);
  }

  function memberMenu(m: GroupMember) {
    if (!group || m.userId === userId) return;
    const buttons: { text: string; style?: "cancel" | "destructive"; onPress?: () => void }[] = [
      { text: tg.report, onPress: () => setReporting(m) },
    ];
    if (isAdmin) {
      buttons.push({
        text: tg.remove,
        style: "destructive",
        onPress: () =>
          Alert.alert(tg.confirmRemove(m.displayName), undefined, [
            { text: t.common.cancel, style: "cancel" },
            {
              text: tg.remove,
              style: "destructive",
              onPress: () =>
                void act(() => removeMember(supabase, userId, group.id, m.userId), tg.removed(m.displayName), () => {
                  setNewCode(null);
                  void reload();
                }),
            },
          ]),
      });
    }
    buttons.push({ text: t.common.cancel, style: "cancel" });
    Alert.alert(m.displayName, undefined, buttons);
  }

  function confirmNewLink() {
    if (!group) return;
    Alert.alert(tg.confirmNewLink, undefined, [
      { text: t.common.cancel, style: "cancel" },
      {
        text: tg.newLink,
        onPress: () =>
          void (async () => {
            setBusy(true);
            const r = await regenerateInviteCode(supabase, group.id);
            setBusy(false);
            if (!r.ok) return Alert.alert(r.error);
            setNewCode(r.code);
            toast.show(tg.newLinkDone);
          })(),
      },
    ]);
  }

  return (
    <>
      <Stack.Screen options={{ title: group?.name ?? "Groupe" }} />
      {Platform.OS !== "web" && group ? (
        // Barre d'outils native : partager l'invitation et proposer un moment.
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon={icons.share} accessibilityLabel={tg.share} onPress={share} />
          <Stack.Toolbar.Button icon={icons.add} accessibilityLabel={tg.proposeMoment} onPress={proposeFree} />
        </Stack.Toolbar>
      ) : null}
      <Screen edges={[]} refreshing={refreshing} onRefresh={refresh}>
        <ErrorText>{error}</ErrorText>
        {!data && !error ? <Loading /> : null}
        {data && !group ? (
          <EmptyState icon="group" title="Groupe introuvable" text="Ce groupe n'existe plus, ou tu n'en fais plus partie." />
        ) : null}
        {group && link ? (
          <>
            {alone ? (
              <Card tone="accent">
                <Body bold>{tg.inviteFirst}</Body>
                <Muted>{tg.aloneHint}</Muted>
                <Button icon="share" label={tg.share} onPress={share} />
              </Card>
            ) : (
              <Card>
                <Row nowrap gap={space.md}>
                  <AvatarStack names={memberNames} size={32} />
                  <Fill>
                    <Body bold>{tg.members(group.members.length)}</Body>
                  </Fill>
                  <Button size="small" variant="secondary" icon="personAdd" label={tg.sections.invite} onPress={share} />
                </Row>
              </Card>
            )}

            <Notice>{flash}</Notice>

            <Section>
              <Heading action={{ label: tg.proposeMoment, onPress: proposeFree }}>{tg.groupPlans}</Heading>
              {data.plans.length === 0 ? (
                <Muted>
                  {alone
                    ? "Aucun plan à venir. Tu peux déjà proposer un moment : tes amis le verront en arrivant."
                    : `Aucun plan à venir. Cherche un moment ci-dessous, ou touche « ${tg.proposeMoment} ».`}
                </Muted>
              ) : null}
              {data.plans.map((p, i) => <PlanCard key={p.id} index={i} plan={p} onChanged={() => void reload()} />)}
            </Section>

            {!alone ? (
              <Section>
                <Heading>{t.meetups.title}</Heading>
                <FreeNow groupId={group.id} onPropose={proposeFromFreeNow} />
                <MeetupFinder groupId={group.id} members={group.members} onPropose={proposeFromSlot} />
              </Section>
            ) : null}

            {Platform.OS === "ios" ? (
              <Section>
                <Heading>{tg.favoritesTitle}</Heading>
                <PlaceMap
                  points={[
                    ...group.favorites.map((f) => ({ id: f.id, lat: f.lat, lng: f.lng, label: f.name })),
                    ...(fav ? [{ id: "nouveau", lat: fav.lat, lng: fav.lng, label: fav.name || "Nouveau lieu", highlighted: true }] : []),
                  ]}
                  onPick={pickFavorite}
                  // Recadrer seulement quand les favoris changent, pas à chaque toucher.
                  frameKey={group.favorites.map((f) => f.id).join("|")}
                />
                {fav ? (
                  <Reveal>
                    <Card>
                      <Field
                        label="Nom du lieu"
                        value={fav.name}
                        placeholder={tg.favoritePlaceholder}
                        onChangeText={(v) => setFav({ ...fav, name: v, touched: true })}
                        maxLength={100}
                      />
                      <ErrorText>{favError}</ErrorText>
                      <Row nowrap>
                        <Fill>
                          <Button size="small" variant="secondary" label="Annuler" disabled={favBusy} onPress={() => setFav(null)} />
                        </Fill>
                        <Fill>
                          <Button size="small" label="Ajouter au groupe" busy={favBusy} disabled={favBusy || !fav.name.trim()} onPress={() => void saveFavorite()} />
                        </Fill>
                      </Row>
                    </Card>
                  </Reveal>
                ) : (
                  <Footnote>
                    {group.favorites.length === 0
                      ? `${tg.noFavorites} Touche la carte à l'endroit voulu pour ajouter un café, un parc…`
                      : "Touche la carte à l'endroit voulu pour ajouter un lieu au groupe."}
                  </Footnote>
                )}
              </Section>
            ) : null}

            <ListGroup header={`${tg.sections.members} (${group.members.length})`}>
              {group.members.map((m) => (
                <ListRow
                  key={m.userId}
                  leading={<Avatar name={m.displayName} size={36} />}
                  title={m.userId === userId ? `${m.displayName}${tg.you}` : m.displayName}
                  trailing={m.role === "admin" ? <Badge>{tg.admin}</Badge> : undefined}
                  onPress={m.userId === userId || busy ? undefined : () => memberMenu(m)}
                  accessibilityHint={m.userId === userId ? undefined : isAdmin ? `${tg.report}, ${tg.remove}` : tg.report}
                />
              ))}
            </ListGroup>

            <ListGroup header={tg.inviteLink} footer={tg.inviteBody}>
              <ListRow icon="link" title={tg.share} subtitle={link} onPress={share} />
              {isAdmin ? <ListRow icon="refresh" title={tg.newLink} onPress={busy ? undefined : confirmNewLink} /> : null}
            </ListGroup>

            <ListGroup>
              <ListRow icon="signOut" title={tg.leave} destructive onPress={busy ? undefined : confirmLeave} />
            </ListGroup>
          </>
        ) : null}
      </Screen>
      {reporting && group ? (
        <ReportSheet
          groupId={group.id}
          member={reporting}
          onClose={() => setReporting(null)}
          onSent={(text) => {
            setReporting(null);
            setFlash(text);
          }}
        />
      ) : null}
      {draft && group ? (
        <ProposeSheet
          draft={draft}
          members={group.members}
          places={places}
          onClose={() => setDraft(null)}
          onSent={(message) => {
            setDraft(null);
            setFlash(message);
            void reload();
          }}
        />
      ) : null}
    </>
  );
}
