import type { CSSProperties } from 'react';
import {
  ICONS,
  LOGO_PATHS,
  LOGO_VIEW_BOX,
} from '../../src/instagram-posts/brand';
import { NIGHT, WHITE } from '../theme';

/* The logo, its cut-outs in the night colour like the slides'. */
export const Logo = ({ height }: { height: number }) => (
  <svg
    viewBox={LOGO_VIEW_BOX}
    height={height}
    width={(height * 744) / 622}
    fill="none"
    strokeWidth={20}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {LOGO_PATHS.map(({ d, cutOut, outline }) => (
      <path
        key={d.slice(0, 24)}
        d={d}
        fill={cutOut ? NIGHT : WHITE}
        stroke={outline === 'white' ? WHITE : NIGHT}
      />
    ))}
  </svg>
);

/* "tulum" beside the logo, as on the slides. */
export const Brand = ({ size = 50 }: { size?: number }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: size * 0.32,
      color: WHITE,
      fontSize: size,
      fontWeight: 900,
      letterSpacing: -0.5,
    }}
  >
    <Logo height={size * 0.92} />
    tulum
  </div>
);

export type IconName = keyof typeof ICONS;

/* A Lucide icon from the slides' set. */
export const Icon = ({
  name,
  color,
  size,
}: {
  name: IconName;
  color: string;
  size: number;
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={2.25}
    strokeLinecap="round"
    strokeLinejoin="round"
    dangerouslySetInnerHTML={{ __html: ICONS[name] }}
  />
);

/* A rounded label with an icon, such as the group or the date. */
export const Chip = ({
  icon,
  text,
  background,
  color,
  fontSize = 34,
  style,
}: {
  icon?: IconName;
  text: string;
  background: string;
  color: string;
  fontSize?: number;
  style?: CSSProperties;
}) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: fontSize * 0.36,
      padding: `${fontSize * 0.34}px ${fontSize * 0.62}px`,
      borderRadius: fontSize * 2,
      background,
      color,
      fontSize,
      fontWeight: 900,
      lineHeight: 1,
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    {icon ? <Icon name={icon} color={color} size={fontSize * 1.05} /> : null}
    {text}
  </div>
);
