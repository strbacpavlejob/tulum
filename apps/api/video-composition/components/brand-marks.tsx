import type { CSSProperties } from 'react';
import {
  ICONS,
  LOGO_PATHS,
  LOGO_VIEW_BOX,
  logoColors,
  SITE_DARK,
} from '../../src/instagram-posts/brand';
import { WHITE } from '../theme';

/*
 * The logo in the website's colours, as on the slides. On a purple
 * background (the pop look's) its purple would vanish, so `tile` sets it on
 * a rounded square of the website's dark background, like an app icon.
 */
export const Logo = ({
  height,
  tile = false,
}: {
  height: number;
  tile?: boolean;
}) => {
  const svg = (
    <svg
      viewBox={LOGO_VIEW_BOX}
      height={height}
      width={(height * 744) / 622}
      fill="none"
      strokeWidth={20}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {LOGO_PATHS.map((path) => (
        <path key={path.d.slice(0, 24)} d={path.d} {...logoColors(path)} />
      ))}
    </svg>
  );
  if (!tile) return svg;
  return (
    <div
      style={{
        display: 'flex',
        padding: height * 0.22,
        borderRadius: height * 0.36,
        backgroundColor: SITE_DARK,
      }}
    >
      {svg}
    </div>
  );
};

/* "tulum" beside the logo, as on the slides. */
export const Brand = ({
  size = 50,
  tile = false,
}: {
  size?: number;
  tile?: boolean;
}) => (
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
    <Logo height={size * (tile ? 0.6 : 0.92)} tile={tile} />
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
