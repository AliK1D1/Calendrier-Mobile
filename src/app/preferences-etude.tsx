import { useState } from "react";
import { ScrollView, View } from "react-native";

import { useToast } from "@/components/toast";
import { Button, Card, Chip, ErrorText, Label, Loading, Muted, Screen } from "@/components/ui";
import { saveStudyPreferences } from "@/features/settings";
import { formatClockLocale, formatDuration } from "@/lib/i18n/format";
import { getMyStudyPreferences } from "@/lib/profile";
import type { StudyPreferences } from "@/lib/scheduling/types";
import {
  adjustStudyPrefsChoice,
  BREAK_CHOICES,
  KEEP_FREE_CHOICES,
  SESSION_LENGTH_CHOICES,
  STUDY_HOUR_CHOICES,
  type StudyPrefsChoice,
  studyPrefsOptions,
} from "@/lib/study/validation";
import { formatClock, parseClock } from "@/lib/scheduling/weeklyBlocks";
import { locale, t } from "@/services/i18n";
import { useAuthed } from "@/services/session";
import { useLoad } from "@/services/use-load";
import { space } from "@/theme/colors";

const ts = t.profile.study;

/** Liste triée qui contient toujours la valeur actuelle. */
const withCurrent = (list: readonly number[], current: number) => [...new Set([...list, current])].sort((a, b) => a - b);

/** Préférences d'étude, comme dans /profil sur le site : séances, pauses, heures, veille, soirées. */
export default function PreferencesEtude() {
  const { supabase, userId } = useAuthed();
  const { data, error } = useLoad(async () => getMyStudyPreferences(supabase, userId), `${userId}:prefs-etude`);
  return (
    <Screen>
      <Muted>{ts.description}</Muted>
      <ErrorText>{error}</ErrorText>
      {data === undefined && !error ? <Loading kind="list" /> : null}
      {data === null ? <ErrorText>{"Lecture des préférences impossible. Réessaie plus tard."}</ErrorText> : null}
      {data ? <PrefsForm prefs={data} /> : null}
    </Screen>
  );
}

function ChoiceLine<T extends string | number>({
  label,
  values,
  value,
  text,
  onChange,
}: {
  label: string;
  values: readonly T[];
  value: T;
  text: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Label>{label}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {values.map((v) => (
          <Chip key={String(v)} label={text(v)} selected={v === value} onPress={() => onChange(v)} />
        ))}
      </ScrollView>
    </View>
  );
}

function PrefsForm({ prefs }: { prefs: StudyPreferences }) {
  const { supabase, userId } = useAuthed();
  const toast = useToast();
  const [choice, setChoice] = useState<StudyPrefsChoice>(() =>
    adjustStudyPrefsChoice({
      minSession: prefs.minSessionMinutes,
      maxSession: prefs.maxSessionMinutes,
      maxPerDay: prefs.maxStudyMinutesPerDay,
      start: parseClock(prefs.studyHours.start) ?? 8 * 60,
      end: parseClock(prefs.studyHours.end) ?? 22 * 60,
    }),
  );
  const [breakMinutes, setBreak] = useState(prefs.breakMinutes);
  const [eve, setEve] = useState(prefs.eveCutoff ?? "");
  const [keepFree, setKeep] = useState(Math.round(prefs.keepFreeRatio * 100));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<StudyPrefsChoice>) => setChoice((c) => adjustStudyPrefsChoice({ ...c, ...patch }));
  const options = studyPrefsOptions(choice);
  const duration = (m: number) => formatDuration(m, locale);
  const clock = (m: number) => formatClockLocale(m, locale);
  const eveChoices = ["", ...STUDY_HOUR_CHOICES.filter((m) => m >= 17 * 60 && m < 24 * 60).map(formatClock)];

  async function save() {
    setBusy(true);
    setError(null);
    const r = await saveStudyPreferences(supabase, userId, {
      minSession: choice.minSession,
      maxSession: choice.maxSession,
      maxPerDay: choice.maxPerDay,
      breakMinutes,
      studyStart: formatClock(choice.start),
      studyEnd: formatClock(choice.end),
      eveCutoff: eve,
      keepFreePercent: keepFree,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast.show(ts.saved);
  }

  return (
    <Card style={{ gap: space.lg }}>
      <ChoiceLine
        label={ts.minSession}
        values={withCurrent(SESSION_LENGTH_CHOICES.filter((m) => m <= 120), choice.minSession)}
        value={choice.minSession}
        text={duration}
        onChange={(v) => update({ minSession: v })}
      />
      <ChoiceLine label={ts.maxSession} values={withCurrent(options.maxSession, choice.maxSession)} value={choice.maxSession} text={duration} onChange={(v) => update({ maxSession: v })} />
      <ChoiceLine label={ts.maxPerDay} values={withCurrent(options.maxPerDay, choice.maxPerDay)} value={choice.maxPerDay} text={duration} onChange={(v) => update({ maxPerDay: v })} />
      <ChoiceLine
        label={ts.breakBetween}
        values={withCurrent(BREAK_CHOICES, breakMinutes)}
        value={breakMinutes}
        text={(m) => (m === 0 ? ts.noBreak : duration(m))}
        onChange={setBreak}
      />
      <ChoiceLine label={ts.from} values={withCurrent(options.start, choice.start)} value={choice.start} text={clock} onChange={(v) => update({ start: v })} />
      <ChoiceLine label={ts.until} values={withCurrent(options.end, choice.end)} value={choice.end} text={clock} onChange={(v) => update({ end: v })} />
      <ChoiceLine
        label={ts.eve}
        values={eveChoices.includes(eve) ? eveChoices : [...eveChoices, eve]}
        value={eve}
        text={(v) => (v === "" ? ts.noLimit : clock(parseClock(v) ?? 0))}
        onChange={setEve}
      />
      <ChoiceLine
        label={ts.keepFree}
        values={withCurrent(KEEP_FREE_CHOICES, keepFree)}
        value={keepFree}
        text={(p) => (p === 0 ? ts.keepFreeNone : ts.keepFreeAtLeast(p))}
        onChange={setKeep}
      />
      <ErrorText>{error}</ErrorText>
      <Button label={busy ? "Enregistrement…" : ts.save} busy={busy} disabled={busy} onPress={() => void save()} />
    </Card>
  );
}
