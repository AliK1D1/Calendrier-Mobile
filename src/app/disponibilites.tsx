import { formatInTimeZone } from "date-fns-tz";
import { useState } from "react";
import { Alert } from "react-native";

import { ListGroup, ListRow } from "@/components/list";
import { Sheet } from "@/components/sheet";
import { CLOCK_STEPS, Stepper } from "@/components/steppers";
import { useToast } from "@/components/toast";
import { EmptyState, ErrorText, Field, Heading, Loading, Muted, Screen, Section } from "@/components/ui";
import { dayLabelFr } from "@/features/agenda";
import {
  addAvailability,
  availabilityItems,
  type AvailabilityItem,
  deleteAvailability,
  lastAvailabilityDay,
  loadAvailabilities,
} from "@/features/availability";
import { shiftClock } from "@/features/blocks";
import { MAX_AVAILABILITY_NOTE } from "@/lib/scheduling/oneOffAvailability";
import { TIME_ZONE } from "@/lib/scheduling/time";
import { formatClock, formatClockFr, parseClock, shiftDay } from "@/lib/scheduling/weeklyBlocks";
import { locale, t } from "@/services/i18n";
import { useAuthed } from "@/services/session";
import { useLoad } from "@/services/use-load";
import { usePalette } from "@/theme/use-palette";

const ta = t.schedule.availability;
const DAY_STEPS = [{ label: "1 j", by: 1 }, { label: "1 sem.", by: 7 }] as const;

/**
 * Disponibilités ponctuelles, comme dans /horaire sur le site : « ce samedi, je suis libre de
 * 13 h à 18 h ». Ce jour-là, l'app ne propose des moments que pendant ces heures.
 */
export default function Disponibilites() {
  const { supabase, userId } = useAuthed();
  const toast = useToast();
  const c = usePalette();
  const today = formatInTimeZone(new Date(), TIME_ZONE, "yyyy-MM-dd");
  const { data, error, refreshing, refresh, reload } = useLoad(
    async () => availabilityItems(await loadAvailabilities(supabase, userId, today), today, locale),
    `${userId}:disponibilites`,
  );
  const [adding, setAdding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function remove(item: AvailabilityItem) {
    Alert.alert(ta.removeLabel(dayLabelFr(item.day), item.timeLabel), undefined, [
      { text: t.common.cancel, style: "cancel" },
      {
        text: ta.remove,
        style: "destructive",
        onPress: () =>
          void (async () => {
            const r = await deleteAvailability(supabase, userId, item.id);
            if (!r.ok) return setActionError(r.error);
            setActionError(null);
            toast.show(ta.deleted);
            void reload();
          })(),
      },
    ]);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Muted>{ta.intro}</Muted>
      <ErrorText>{error}</ErrorText>
      <ErrorText>{actionError}</ErrorText>
      {!data && !error ? <Loading kind="list" /> : null}
      {data ? (
        <Section>
          <Heading action={{ label: ta.add, onPress: () => setAdding(true) }}>{ta.title}</Heading>
          {data.length === 0 ? (
            <EmptyState icon="calendar" title={ta.none} action={{ label: ta.add, icon: "add", onPress: () => setAdding(true) }} />
          ) : (
            <ListGroup>
              {data.map((a) => (
                <ListRow
                  key={a.id}
                  icon="calendar"
                  title={`${dayLabelFr(a.day)}, ${a.timeLabel}`}
                  subtitle={a.note || undefined}
                  chevron={false}
                  onPress={() => remove(a)}
                  accessibilityHint={ta.removeLabel(dayLabelFr(a.day), a.timeLabel)}
                  swipe={[{ label: ta.remove, icon: "trash", color: c.danger, onPress: () => remove(a) }]}
                />
              ))}
            </ListGroup>
          )}
        </Section>
      ) : null}
      {adding ? (
        <AddSheet
          today={today}
          onClose={() => setAdding(false)}
          onAdd={async (input) => {
            const r = await addAvailability(supabase, userId, input, today);
            if (!r.ok) return r.error;
            setAdding(false);
            toast.show(ta.added);
            void reload();
            return null;
          }}
        />
      ) : null}
    </Screen>
  );
}

function AddSheet({
  today,
  onClose,
  onAdd,
}: {
  today: string;
  onClose: () => void;
  onAdd: (input: { day: string; start: string; end: string; note: string }) => Promise<string | null>;
}) {
  const last = lastAvailabilityDay(today);
  const [day, setDay] = useState(today);
  const [start, setStart] = useState("13:00");
  const [end, setEnd] = useState("18:00");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clampDay = (d: string) => (d < today ? today : d > last ? last : d);

  async function save() {
    setBusy(true);
    setError(null);
    const e = await onAdd({ day, start, end, note });
    setBusy(false);
    if (e) setError(e);
  }

  return (
    <Sheet title={ta.title} confirmLabel={ta.add} busy={busy} onConfirm={() => void save()} onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      <Stepper
        label={ta.day}
        value={dayLabelFr(day)}
        steps={DAY_STEPS}
        onShift={(n) => setDay(clampDay(shiftDay(day, n)))}
        picker={{ mode: "date", day, onPick: (d) => setDay(clampDay(d)) }}
      />
      <Stepper
        label={ta.from}
        value={formatClockFr(parseClock(start) ?? 0)}
        steps={CLOCK_STEPS}
        onShift={(m) => setStart(shiftClock(start, m, 0, 24 * 60 - 15))}
        picker={{ mode: "time", minutes: parseClock(start) ?? 0, step: 5, min: 0, max: 24 * 60 - 15, onPick: (m) => setStart(formatClock(m)) }}
      />
      <Stepper
        label={ta.to}
        value={formatClockFr(parseClock(end) ?? 0)}
        steps={CLOCK_STEPS}
        onShift={(m) => setEnd(shiftClock(end, m, 15, 24 * 60))}
        picker={{ mode: "time", minutes: parseClock(end) ?? 0, step: 5, min: 15, max: 24 * 60 - 5, onPick: (m) => setEnd(formatClock(m)) }}
      />
      <Field label={ta.note} placeholder={ta.notePlaceholder} value={note} onChangeText={setNote} maxLength={MAX_AVAILABILITY_NOTE} />
    </Sheet>
  );
}
