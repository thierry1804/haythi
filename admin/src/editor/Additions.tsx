import { createUsePuck, useGetPuck } from '@puckeditor/core';
import { Plus } from 'lucide-react';
import { config } from './config';
import { IconOf, labelOf } from './palette';

const usePuckStore = createUsePuck();

type Field = { type: string; allow?: string[] };

/** Types qu'accepte chaque zone d'un composant. */
function slotsOf(type: string): [string, string[]][] {
  const fields = (config.components as Record<string, { fields?: Record<string, Field> }>)[type]?.fields ?? {};
  return Object.entries(fields)
    .filter(([, field]) => field.type === 'slot')
    .map(([name, field]) => [name, field.allow ?? []]);
}

/** Boutons d'ajout sous les réglages de l'élément sélectionné. */
export default function Additions() {
  const selected = usePuckStore((s) => s.selectedItem);
  const parentType = usePuckStore((s) =>
    s.selectedItem ? s.getParentById(s.selectedItem.props.id)?.type : undefined,
  );
  const getPuck = useGetPuck();
  if (!selected) return null;

  function insert(componentType: string, destinationZone: string, destinationIndex: number) {
    const { dispatch } = getPuck();
    dispatch({ type: 'insert', componentType, destinationZone, destinationIndex });
    dispatch({ type: 'setUi', ui: { itemSelector: { zone: destinationZone, index: destinationIndex } } });
  }

  const { id } = selected.props;
  const slots = slotsOf(selected.type);
  // Élément d'une liste : on peut en ajouter un semblable juste après.
  const sibling = parentType && slotsOf(parentType).some(([, allow]) => allow.includes(selected.type));
  if (!slots.length && !sibling) return null;

  const button = (key: string, type: string, text: string, onClick: () => void) => (
    <button key={key} type="button" onClick={onClick}>
      <IconOf type={type} size={16} />
      <span>{text}</span>
      <Plus size={14} aria-hidden="true" />
    </button>
  );

  return (
    <div className="additions">
      <h3>Ajouter</h3>
      {slots.flatMap(([name, allow]) =>
        allow.map((type) =>
          button(`${name}-${type}`, type, labelOf(type), () => {
            const list = (getPuck().selectedItem?.props as Record<string, unknown[]>)?.[name] ?? [];
            insert(type, `${id}:${name}`, list.length);
          }),
        ),
      )}
      {sibling &&
        button('sibling', selected.type, `${labelOf(selected.type)} à la suite`, () => {
          const at = getPuck().getSelectorForId(id);
          if (at?.zone) insert(selected.type, at.zone, at.index + 1);
        })}
    </div>
  );
}
