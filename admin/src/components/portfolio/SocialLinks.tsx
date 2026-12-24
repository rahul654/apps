import { useState } from 'react';
import { SOCIAL_PREFIXES, fieldId, isUrlOk, type SocialLink } from '../../lib/portfolio';
import { addItem, moveItem, newSocial, pathString, removeItem, setAt, type Path } from '../../lib/portfolioEdit';
import { Icon } from '../Icon';
import { focusSoon, ItemButtons, URL_PROBLEM, type Run } from './fields';
import { Glyph, useIconExists } from './Glyph';
import { IconPicker } from './IconPicker';

const LIST: Path = ['footer', 'footerSocialDetails'];

function SocialRow({ link, index, count, run, onChangeIcon }: { link: SocialLink; index: number; count: number; run: Run; onChangeIcon: () => void }) {
  const exists = useIconExists(link.socialIconType);
  const itemId = (i: number) => fieldId(pathString([...LIST, i]));
  const urlId = fieldId(pathString([...LIST, index, 'socialLink']));
  const iconId = fieldId(pathString([...LIST, index, 'socialIconType']));
  const urlBad = !isUrlOk(link.socialLink);
  const iconBad = exists === false;
  const label = `social link ${index + 1}`;
  return (
    <li className="pf-social" id={itemId(index)} tabIndex={-1}>
      <button
        type="button"
        id={iconId}
        className="pf-icon-btn pf-social-icon"
        onClick={onChangeIcon}
        aria-label={`Change the icon of ${label}: ${link.socialIconType}`}
        aria-invalid={iconBad || undefined}
        title={link.socialIconType}
      >
        <Glyph name={link.socialIconType} />
      </button>
      <div className="field">
        <label htmlFor={urlId} className="sr-only">
          URL of {label}
        </label>
        <input
          id={urlId}
          type="url"
          inputMode="url"
          spellCheck={false}
          className="input mono"
          placeholder="https://…"
          value={link.socialLink}
          aria-invalid={urlBad || undefined}
          aria-describedby={urlBad || iconBad ? `${urlId}-err` : undefined}
          onChange={(e) => run((c) => setAt(c, [...LIST, index, 'socialLink'], e.target.value.trim()))}
        />
        <span className="tiny muted mono">{link.socialIconType}</span>
        {(urlBad || iconBad) && (
          <span id={`${urlId}-err`} className="error-text small">
            {[urlBad && URL_PROBLEM, iconBad && `${link.socialIconType} is not a react-icons name`].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      <ItemButtons
        idBase={itemId}
        label={label}
        index={index}
        count={count}
        onMove={(d) => run((c) => moveItem(c, LIST, index, d))}
        onRemove={() => {
          if (run((c) => removeItem(c, LIST, index))) focusSoon(count > 1 ? fieldId(pathString([...LIST, Math.min(index, count - 2), 'socialLink'])) : 'pf-social-add');
        }}
      />
    </li>
  );
}

/** Footer social links: an icon (ai/fa sets) and a URL each. */
export function SocialLinks({ links, run }: { links: readonly SocialLink[]; run: Run }) {
  const [picker, setPicker] = useState<{ index: number | null } | null>(null);
  const listId = fieldId(pathString(LIST));
  const replacing = picker?.index ?? null;
  return (
    <div className="pf-list-wrap" id={listId} tabIndex={-1} role="group" aria-labelledby={`${listId}-title`}>
      <div className="row wrap between">
        <h3 id={`${listId}-title`} className="pf-sub">
          Social links <span className="count-pill">{links.length}</span>
        </h3>
        <button type="button" id="pf-social-add" className="btn small" onClick={() => setPicker({ index: null })}>
          <Icon name="plus" />
          Add social link
        </button>
      </div>
      {links.length === 0 ? (
        <p className="small muted">None yet.</p>
      ) : (
        <ol className="pf-list">
          {links.map((link, i) => (
            <SocialRow key={i} link={link} index={i} count={links.length} run={run} onChangeIcon={() => setPicker({ index: i })} />
          ))}
        </ol>
      )}
      {picker && (
        <IconPicker
          title={replacing === null ? 'Pick the new link’s icon' : `Change the icon of social link ${replacing + 1}`}
          prefixes={SOCIAL_PREFIXES}
          current={replacing === null ? undefined : links[replacing]?.socialIconType}
          onPick={(name) => {
            if (replacing === null) {
              if (run((c) => addItem(c, LIST, newSocial(name)))) {
                setPicker(null);
                focusSoon(fieldId(pathString([...LIST, links.length, 'socialLink'])));
              }
            } else if (run((c) => setAt(c, [...LIST, replacing, 'socialIconType'], name))) {
              setPicker(null);
            }
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
