import type { ReactNode } from 'react';
import { Svg } from 'react-native-svg';

import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconProps } from './types';

export interface IconBaseProps extends IconProps {
  children: ReactNode;
}

/**
 * Shared shell for every hand-drawn icon in this set.
 *
 * All icons are drawn on a 24x24 grid, stroke-only, with round caps and joins,
 * so a single component owns geometry-independent presentation: sizing,
 * colour, stroke weight and accessibility wiring.
 *
 * Not exported from the barrel — consumers use the individual icon components.
 */
export function IconBase({
  children,
  size = 24,
  color = ICON_DEFAULT_COLOR,
  strokeWidth = 1.8,
  accessibilityLabel,
}: IconBaseProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={!!accessibilityLabel}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </Svg>
  );
}
