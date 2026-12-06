import { ArrowDown, ArrowUp, Copy, GripVertical, ImageOff, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { MAX_PROJECTS, cardsOf, orderedIds, read, type Errors, type Lang, type Pages } from './model';

type Props = {
  pages: Pages;
  problems: Record<string, Partial<Record<Lang, Errors>>>;
  onOpen: (id: string) => void;
  onMove: (id: string, to: number) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
};

function Thumb({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <span className="projects-thumb projects-thumb-empty" role="img" aria-label="Pas d’image">
        <ImageOff size={18} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="projects-thumb">
      <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
    </span>
  );
}

export default function ProjectList({ pages, problems, onOpen, onMove, onDuplicate, onDelete }: Props) {
  const ids = orderedIds(pages);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const find = (lang: Lang, id: string) => cardsOf(pages[lang]).find((c) => c.props.id === id);

  return (
    <ol className="projects-list" aria-label="Projets, dans l’ordre d’affichage">
      {ids.map((id, i) => {
        const fr = find('FR', id);
        const en = find('EN', id);
        const v = read((fr ?? en)!);
        const en_v = en ? read(en) : null;
        const bad = problems[id];
        const missing = !fr ? 'FR' : !en ? 'EN' : null;
        const name = v.title || 'Sans titre';
        return (
          <li
            key={id}
            className={`projects-item${drag === id ? ' dragging' : ''}${over === id && drag && drag !== id ? ' over' : ''}`}
            draggable
            onDragStart={(e) => {
              setDrag(id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', id);
            }}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              setOver(id);
            }}
            onDragLeave={() => setOver((o) => (o === id ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              if (drag && drag !== id) onMove(drag, i);
              setDrag(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
          >
            <span className="projects-grip" aria-hidden="true" title="Glisser pour réordonner">
              <GripVertical size={16} />
            </span>
            <span className="projects-pos" aria-hidden="true">
              {i + 1}
            </span>
            <Thumb src={v.image} />
            <div className="projects-main">
              <button type="button" className="projects-name" onClick={() => onOpen(id)}>
                {name}
              </button>
              {en_v && fr && en_v.title !== v.title && <span className="projects-sub">EN : {en_v.title || 'Sans titre'}</span>}
              <div className="projects-meta">
                {v.status && <span className="badge projects-status">{v.status}</span>}
                {v.tags.slice(0, 4).map((t, k) => (
                  <span key={k} className="projects-tag">
                    {t}
                  </span>
                ))}
                {v.tags.length > 4 && <span className="projects-tag">+{v.tags.length - 4}</span>}
                {v.tags.length === 0 && <span className="projects-sub">Aucun mot-clé</span>}
              </div>
              {(bad || missing) && (
                <p className="projects-warn">
                  <TriangleAlert size={14} aria-hidden="true" />
                  {missing && `Absent en ${missing}. `}
                  {bad && 'À corriger avant l’enregistrement.'}
                </p>
              )}
            </div>
            <div className="projects-actions">
              <button type="button" className="btn secondary projects-iconbtn" aria-label={`Modifier ${name}`} title="Modifier" onClick={() => onOpen(id)}>
                <Pencil size={15} aria-hidden="true" />
              </button>
              <button type="button" className="btn secondary projects-iconbtn" aria-label={`Monter ${name}`} title="Monter" disabled={i === 0} onClick={() => onMove(id, i - 1)}>
                <ArrowUp size={15} aria-hidden="true" />
              </button>
              <button type="button" className="btn secondary projects-iconbtn" aria-label={`Descendre ${name}`} title="Descendre" disabled={i === ids.length - 1} onClick={() => onMove(id, i + 1)}>
                <ArrowDown size={15} aria-hidden="true" />
              </button>
              <button type="button" className="btn secondary projects-iconbtn" aria-label={`Dupliquer ${name}`} title="Dupliquer" disabled={ids.length >= MAX_PROJECTS} onClick={() => onDuplicate(id)}>
                <Copy size={15} aria-hidden="true" />
              </button>
              <button type="button" className="btn secondary projects-iconbtn projects-danger" aria-label={`Supprimer ${name}`} title="Supprimer" onClick={() => onDelete(id)}>
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
