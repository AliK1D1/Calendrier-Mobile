import { router } from "expo-router";
import { useState } from "react";
import { Alert, Share, View } from "react-native";

import { AvatarStack } from "@/components/avatar";
import { DateTile } from "@/components/date-tile";
import { Appear } from "@/components/motion";
import { type SwipeAction, SwipeRow } from "@/components/swipe";
import { Badge, Body, Button, Card, Divider, ErrorText, Fill, Meta, Muted, Row, type Tone } from "@/components/ui";
import { dayOfInstant, namesSummary } from "@/features/display";
import { cancelPlan, respondToPlan, sharePlan, stopSharingPlan } from "@/features/actions";
import { planShareMessage } from "@/features/share";
import type { LeaveByView } from "@/lib/plans/leaveBy";
import { canSharePlan } from "@/lib/plans/share";
import { isAwaitingMe, type PlanView } from "@/lib/plans/view";
import { locale, t } from "@/services/i18n";
import { SITE_URL } from "@/services/site";
import { useAuthed } from "@/services/session";
import { space } from "@/theme/colors";
import { shape } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

const tp = t.plans;

const MODE_ICON = { walk: "travel", bike: "bike", transit: "bus", car: "car" } as const;

/** Quand partir de mon lieu d'avant (seulement pour moi), comme sur le site. */
function LeaveBy({ leaveBy: l }: { leaveBy: LeaveByView }) {
  const c = usePalette();
  return (
    <View
      accessibilityLabel={tp.leaveBy}
      style={{
        gap: 2,
        padding: space.md,
        borderRadius: shape.control,
        backgroundColor: c.background,
        borderWidth: 1,
        borderColor: l.warning ? c.warning : c.border,
      }}
    >
      <Meta icon={MODE_ICON[l.mode]} color={c.text}>{l.detail ? `${l.main} · ${l.detail}` : l.main}</Meta>
      {l.urgent ? <Body bold color={c.primary}>{l.urgent}</Body> : null}
      {l.transit ? <Muted>{l.transit}</Muted> : null}
      {l.warning ? <Meta icon="alert" color={c.warning}>{l.warning}</Meta> : null}
      {l.note ? <Muted>{l.note}</Muted> : null}
    </View>
  );
}

/**
 * Un plan : la date en étiquette, quoi, quand, où, qui y va, et mes boutons de réponse.
 */
export function PlanCard({ plan, onChanged, index = 0 }: { plan: PlanView; onChanged: () => void; index?: number }) {
  const { supabase } = useAuthed();
  const c = usePalette();
  const [busy, setBusy] = useState<"yes" | "no" | "cancel" | "share" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const awaiting = isAwaitingMe(plan);

  async function run(kind: "yes" | "no" | "cancel") {
    setBusy(kind);
    setError(null);
    const r =
      kind === "cancel"
        ? await cancelPlan(supabase, plan.id)
        : await respondToPlan(supabase, plan.id, kind === "yes");
    setBusy(null);
    if (!r.ok) setError(r.error);
    else onChanged();
  }

  const series = plan.repeatLabel !== null;
  const ts = tp.share;
  const guests = plan.guests ?? [];

  /** Carte « moment trouvé » : lien public à coller dans la conversation de groupe. */
  async function share() {
    setBusy("share");
    setError(null);
    const r = await sharePlan(supabase, plan.id, SITE_URL);
    setBusy(null);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    // Le lien est aussi dans le message : certaines apps ignorent « url ».
    await Share.share({ message: planShareMessage(plan, r.url, locale), title: ts.panelTitle });
    if (!plan.share) onChanged();
  }

  function confirmStopSharing() {
    Alert.alert(ts.stop, ts.confirmStop(plan.title), [
      { text: t.common.cancel, style: "cancel" },
      {
        text: ts.stop,
        style: "destructive",
        onPress: () =>
          void (async () => {
            setBusy("share");
            const r = await stopSharingPlan(supabase, plan.id);
            setBusy(null);
            if (!r.ok) setError(r.error);
            else onChanged();
          })(),
      },
    ]);
  }

  function confirmCancel() {
    Alert.alert(
      series ? tp.stopSeries : tp.cancelPlan,
      series ? tp.confirmStopSeries(plan.title) : tp.confirmCancel(plan.title),
      [
        { text: "Garder", style: "cancel" },
        {
          text: series ? tp.stopSeries : tp.cancelPlan,
          style: "destructive",
          onPress: () => void run("cancel"),
        },
      ],
    );
  }

  const status = plan.state === "cancelled"
    ? tp.status.cancelled
    : plan.state === "past"
      ? tp.status.past
      : plan.isMine
        ? tp.status.mine
        : awaiting
          ? tp.status.yourTurn
          : plan.myResponse === "yes"
            ? tp.status.accepted
            : plan.myResponse === "no"
              ? tp.status.declined
              : tp.status.info;
  const tone: Tone = plan.state === "cancelled"
    ? "danger"
    : plan.state === "past"
      ? "neutral"
      : plan.isMine
        ? "primary"
        : awaiting
          ? "warning"
          : plan.myResponse === "yes"
            ? "success"
            : "neutral";
  const done = plan.state !== "upcoming";
  const live = !done;
  const goingNames = plan.going.map((g) => g.name);
  const canAnswer = plan.state === "upcoming" && plan.invited && !plan.isMine;
  // Glisser la carte : vers la droite pour accepter, vers la gauche pour refuser.
  const accept: SwipeAction[] =
    canAnswer && plan.myResponse !== "yes" && busy === null
      ? [{ label: tp.accept, icon: "check", color: c.success, onPress: () => void run("yes") }]
      : [];
  const decline: SwipeAction[] =
    canAnswer && plan.myResponse !== "no" && busy === null
      ? [{ label: tp.decline, icon: "close", color: c.danger, onPress: () => void run("no") }]
      : [];

  return (
    <Appear index={index}>
    <SwipeRow leading={accept} trailing={decline} radius={shape.card}>
    <Card>
      <Row nowrap align="flex-start" gap={space.md}>
        <DateTile day={dayOfInstant(plan.startsAt)} dimmed={done} />
        <Fill>
          <View style={{ gap: 3 }}>
            <Body bold color={done ? c.muted : undefined}>{plan.title}</Body>
            {/* Le jour est dans l'étiquette de date ; les lecteurs d'écran l'entendent ici. */}
            <Meta icon="clock" accessibilityLabel={`${plan.dayLabel}, ${plan.timeLabel}`}>{plan.timeLabel}</Meta>
            <Meta icon="pin">{plan.where}</Meta>
            {plan.repeatLabel ? <Meta icon="repeat">{plan.repeatLabel}</Meta> : null}
          </View>
        </Fill>
      </Row>
      <Row>
        <Badge tone={tone}>{status}</Badge>
        <Badge icon="group">{plan.groupName}</Badge>
        {plan.review ? <Badge tone="warning" icon="alert">{tp.reviewBadge}</Badge> : null}
      </Row>
      {live && plan.review ? (
        <View style={{ gap: space.xs }}>
          {plan.review.mine ? <Meta icon="alert" color={c.warning}>{plan.review.mine}</Meta> : null}
          {plan.review.others ? <Meta icon="alert" color={c.warning}>{plan.review.others}</Meta> : null}
          <Muted>{tp.reviewHint}</Muted>
          <Button size="small" variant="secondary" icon="search" label={tp.findAnother} onPress={() => router.push(`/groupe/${plan.groupId}`)} />
        </View>
      ) : null}
      {live && plan.leaveBy ? <LeaveBy leaveBy={plan.leaveBy} /> : null}
      {goingNames.length > 0 ? (
        <Row nowrap gap={space.sm}>
          <AvatarStack names={goingNames} size={24} />
          <Fill>
            <Muted>{`${tp.yes} ${namesSummary(goingNames, 3)}`}</Muted>
          </Fill>
        </Row>
      ) : (
        <Muted>{`${tp.proposedBy} ${plan.isMine ? tp.you : plan.creatorName}`}</Muted>
      )}
      {plan.waiting.length > 0 ? <Muted>{`${tp.notYet} ${namesSummary(plan.waiting, 3)}`}</Muted> : null}
      {guests.length > 0 ? <Muted>{`${ts.guests} ${namesSummary(guests, 4)}`}</Muted> : null}
      <ErrorText>{error}</ErrorText>
      {canAnswer ? (
        <>
          <Divider />
          <Row nowrap>
            <Fill>
              <Button
                size="small"
                icon={plan.myResponse === "yes" ? "check" : undefined}
                label={series ? tp.acceptSeries : tp.accept}
                variant={plan.myResponse === "yes" ? "secondary" : "primary"}
                busy={busy === "yes"}
                disabled={busy !== null || plan.myResponse === "yes"}
                onPress={() => void run("yes")}
              />
            </Fill>
            <Fill>
              <Button
                size="small"
                icon={plan.myResponse === "no" ? "check" : undefined}
                label={series && plan.myResponse === "yes" ? tp.leaveSeries : tp.decline}
                variant="secondary"
                busy={busy === "no"}
                disabled={busy !== null || plan.myResponse === "no"}
                onPress={() => void run("no")}
              />
            </Fill>
          </Row>
        </>
      ) : null}
      {canSharePlan(plan) ? (
        <>
          <Divider />
          <Row nowrap>
            <Fill>
              <Button
                size="small"
                icon="share"
                label={ts.button}
                variant={plan.share ? "secondary" : "primary"}
                busy={busy === "share"}
                disabled={busy !== null}
                onPress={() => void share()}
              />
            </Fill>
            {plan.share?.canStop ? (
              <Fill>
                <Button
                  size="small"
                  variant="secondary"
                  label={ts.stop}
                  disabled={busy !== null}
                  onPress={confirmStopSharing}
                />
              </Fill>
            ) : null}
          </Row>
        </>
      ) : null}
      {plan.state === "upcoming" && plan.isMine ? (
        <>
          <Divider />
          <Button
            size="small"
            variant="danger"
            label={series ? tp.stopSeries : tp.cancelPlan}
            busy={busy === "cancel"}
            disabled={busy !== null}
            onPress={confirmCancel}
          />
        </>
      ) : null}
    </Card>
    </SwipeRow>
    </Appear>
  );
}
