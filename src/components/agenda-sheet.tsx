/**
 * « Choisir les agendas » (Google : plusieurs) ou « Choisir le calendrier » (Outlook : un seul),
 * comme dans /profil sur le site. La liste vient du compte, par le site.
 */
import { useState } from "react";

import { Icon } from "@/components/icon";
import { ListGroup, ListRow } from "@/components/list";
import { Sheet } from "@/components/sheet";
import { ErrorText, Footnote } from "@/components/ui";
import { type AgendaList, initialAgendaChoice, toggleAgenda } from "@/features/agendas";
import type { Provider } from "@/features/calendars";
import { t } from "@/services/i18n";
import { usePalette } from "@/theme/use-palette";

export function AgendaSheet({
  provider,
  list,
  busy,
  error,
  onSave,
  onClose,
}: {
  provider: Provider;
  list: AgendaList;
  busy: boolean;
  error: string | null;
  onSave: (ids: string[]) => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const [chosen, setChosen] = useState<string[]>(() => initialAgendaChoice(list));
  const google = provider === "google";
  const tg = t.profile.google;
  const to = t.profile.outlook;
  return (
    <Sheet
      title={google ? tg.chooseCalendars : to.chooseCalendar}
      confirmLabel={google ? tg.choose : to.choose}
      busy={busy}
      confirmDisabled={google && chosen.length === 0}
      onConfirm={() => onSave(chosen)}
      onClose={onClose}
    >
      <ErrorText>{error}</ErrorText>
      <ListGroup header={google ? tg.calendarsToRead : to.calendarToRead}>
        {list.calendars.map((cal) => {
          const on = chosen.includes(cal.id);
          return (
            <ListRow
              key={cal.id}
              title={cal.name + (cal.main ? (google ? tg.primarySuffix : to.mainSuffix) : "")}
              chevron={false}
              trailing={on ? <Icon name="check" color={c.primary} /> : undefined}
              onPress={busy ? undefined : () => setChosen((x) => toggleAgenda(provider, x, cal.id))}
            />
          );
        })}
      </ListGroup>
      {google && chosen.length === 0 ? <Footnote>{tg.pickOne}</Footnote> : null}
    </Sheet>
  );
}
