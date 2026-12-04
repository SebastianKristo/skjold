import { useEffect, useState } from 'react';
import { api } from '../api/endpoints';
import type { ItemDetail, MetadataEditorInfo } from '../api/types';
import { EditMetadataDialog } from '../pages/detail/EditMetadataDialog';
import { IdentifyDialog } from '../pages/detail/IdentifyDialog';
import { errorMessage } from '../utils/hooks';
import { useToast } from './Toast';

/**
 * «Rediger metadata …» og «Fiks treff …» fra et kort (blyanten og kortmenyen). Dialogen åpnes der du er, uten å gå inn
 * på detaljsiden. Elementet og skjemaet hentes samtidig, og dialogen vises først når begge er klare, så det ikke
 * blinker en tom «Henter metadata»-dialog først.
 */
export function CardEditDialog({
  itemId,
  mode,
  onClose,
}: {
  itemId: string;
  mode: 'edit' | 'identify';
  onClose: () => void;
}) {
  const notify = useToast();
  const [view, setView] = useState(mode);
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [info, setInfo] = useState<MetadataEditorInfo | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all([
      api.item(itemId, ctrl.signal),
      mode === 'edit'
        ? api.metadataEditor(itemId, ctrl.signal)
        : Promise.resolve(null),
    ])
      .then(([d, i]) => {
        setItem(d);
        setInfo(i);
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        notify(errorMessage(e), 'error');
        onClose();
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hentes én gang når dialogen åpnes
  }, [itemId, mode]);

  if (!item) return null;
  if (view === 'identify')
    return <IdentifyDialog item={item} onClose={onClose} onDone={onClose} />;
  return (
    <EditMetadataDialog
      item={item}
      info={info ?? undefined}
      onClose={onClose}
      onDone={onClose}
      onIdentify={
        item.type === 'movie' || item.type === 'show'
          ? () => setView('identify')
          : undefined
      }
    />
  );
}
