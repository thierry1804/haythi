import { createUsePuck, useGetPuck } from '@puckeditor/core';
import { Copy, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { Node } from './translate';
import { sourceTexts } from './translate';
import { config } from './config';

const usePuckStore = createUsePuck();

type Props = {
  lang: 'FR' | 'EN';
  source: Map<string, Node>;
  /** Traduction automatique, absente si le service n'est pas configuré. */
  translate?: (texts: string[]) => Promise<string[]>;
};

/** Texte de l'autre langue pour l'élément sélectionné, copiable champ par champ. */
export default function SourceText({ lang, source, translate }: Props) {
  const selected = usePuckStore((s) => s.selectedItem);
  const getPuck = useGetPuck();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!selected) return null;
  const texts = sourceTexts(source, selected.type, selected.props.id);
  const keys = Object.keys(texts);
  if (!keys.length) return null;
  const fields = (config.components as Record<string, { fields?: Record<string, { label?: string }> }>)[selected.type]?.fields ?? {};

  function copy(names: string[], values: Record<string, string> = texts) {
    const { dispatch, getSelectorForId, selectedItem } = getPuck();
    const at = selectedItem && getSelectorForId(selectedItem.props.id);
    if (!selectedItem || !at?.zone) return;
    const props = { ...selectedItem.props } as Record<string, unknown>;
    for (const name of names) props[name] = values[name];
    dispatch({
      type: 'replace',
      destinationIndex: at.index,
      destinationZone: at.zone,
      data: { type: selectedItem.type, props },
    } as never);
  }

  async function auto() {
    if (!translate) return;
    setBusy(true);
    setError('');
    try {
      const done = await translate(keys.map((key) => texts[key]));
      copy(keys, Object.fromEntries(keys.map((key, i) => [key, done[i]])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la traduction.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="additions source-text">
      <h3>Source ({lang === 'FR' ? 'anglais' : 'français'})</h3>
      {keys.map((key) => (
        <div key={key} className="source-row">
          <div>
            <small>{fields[key]?.label ?? key}</small>
            <p lang={lang === 'FR' ? 'en' : 'fr'}>{texts[key]}</p>
          </div>
          <button type="button" title="Copier ce texte" aria-label={`Copier : ${fields[key]?.label ?? key}`} onClick={() => copy([key])}>
            <Copy size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
      {translate && (
        <button type="button" disabled={busy} onClick={() => void auto()}>
          <Sparkles size={16} aria-hidden="true" />
          <span>{busy ? 'Traduction…' : 'Traduire automatiquement'}</span>
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {keys.length > 1 && (
        <button type="button" onClick={() => copy(keys)}>
          <Copy size={16} aria-hidden="true" />
          <span>Tout copier</span>
        </button>
      )}
    </div>
  );
}
