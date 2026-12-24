import { useIcons } from '../lib/icons';
import { iconLabel } from '../lib/labels';

/** Skill/tool tiles: icon and name. Unknown icon names are skipped. */
export default function IconGrid({ names, label }: { names: string[]; label: string }) {
  const icons = useIcons(names);
  return (
    <ul className="icon-grid" aria-label={label}>
      {names.map((name, index) => {
        const Icon = icons.get(name);
        if (!Icon) return null;
        const text = iconLabel(name);
        return (
          <li key={index} className="tech-icons" title={text}>
            <Icon aria-hidden="true" />
            <span>{text}</span>
          </li>
        );
      })}
    </ul>
  );
}
