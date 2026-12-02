import { describe, expect, it } from '@jest/globals';
import { BRAND, LOGO_PATHS, logoColors, logoSvg, SITE_DARK } from './brand';

describe('the logo', () => {
  it("is in the website's colours: purple, cut out in its dark background", () => {
    // The left heart, the right heart, the left eye and the right eye.
    expect(LOGO_PATHS.map((path) => logoColors(path))).toEqual([
      { fill: SITE_DARK, stroke: BRAND },
      { fill: BRAND, stroke: BRAND },
      { fill: BRAND, stroke: SITE_DARK },
      { fill: SITE_DARK, stroke: BRAND },
    ]);
  });

  it('cuts out in the background it is drawn on', () => {
    const svg = logoSvg('#ffffff');

    expect(svg.match(/fill="#ffffff"/g)).toHaveLength(2);
    expect(svg).not.toContain(SITE_DARK);
    expect(svg).toContain('viewBox="0 0 744 622"');
  });
});
