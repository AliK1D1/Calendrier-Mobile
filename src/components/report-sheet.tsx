import { useState } from "react";

import { ListGroup, ListRow } from "@/components/list";
import { Sheet } from "@/components/sheet";
import { ErrorText, Field, Muted, Section } from "@/components/ui";
import { Icon } from "@/components/icon";
import { reportMember } from "@/features/actions";
import { REPORT_DETAILS_MAX, REPORT_REASONS, type ReportReason } from "@/lib/groups/report";
import { t } from "@/services/i18n";
import { useAuthed } from "@/services/session";
import { usePalette } from "@/theme/use-palette";

const tg = t.groups;

/**
 * « Signaler » un membre (règle 1.2 de l'App Store) : raison + précisions, envoyé à l'équipe
 * Freecrew. La personne signalée ne sait pas qui l'a signalée.
 */
export function ReportSheet({
  groupId,
  member,
  onClose,
  onSent,
}: {
  groupId: string;
  member: { userId: string; displayName: string };
  onClose: () => void;
  onSent: (text: string) => void;
}) {
  const { supabase, userId } = useAuthed();
  const c = usePalette();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    const r = await reportMember(supabase, userId, { groupId, reportedId: member.userId, reason, details });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onSent(tg.reportSent);
  }

  return (
    <Sheet
      title={tg.reportTitle(member.displayName)}
      confirmLabel={tg.report}
      onConfirm={() => void send()}
      onClose={onClose}
      busy={busy}
      confirmDisabled={!reason}
    >
      <Section>
        <Muted>{tg.reportIntro}</Muted>
        <ListGroup header={tg.reportReason}>
          {REPORT_REASONS.map((r) => (
            <ListRow
              key={r}
              title={tg.reportReasons[r]}
              onPress={() => setReason(r)}
              chevron={false}
              trailing={reason === r ? <Icon name="check" color={c.primary} /> : undefined}
            />
          ))}
        </ListGroup>
        <Field
          label={reason === "other" ? tg.reportDetailsOther : tg.reportDetails}
          value={details}
          onChangeText={setDetails}
          placeholder={tg.reportDetailsPlaceholder}
          maxLength={REPORT_DETAILS_MAX}
          multiline
        />
        <ErrorText>{error}</ErrorText>
      </Section>
    </Sheet>
  );
}
