import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const HeartIcon: IconComponent = ({
  size = 24,
  color = ICON_DEFAULT_COLOR,
  strokeWidth = 1.8,
  accessibilityLabel,
}) => (
  <IconBase
    size={size}
    color={color}
    strokeWidth={strokeWidth}
    accessibilityLabel={accessibilityLabel}
  >
    <Path d="M3.4 10 A4.5 4.5 0 0 1 12 7.4 A4.5 4.5 0 0 1 20.6 10 C19.6 13.2 15.4 16.6 12 20.6 C8.6 16.6 4.4 13.2 3.4 10 Z" />
    <Path d="M8 12.6 H10 L11.3 10.6 L13 14.4 L14.2 12.6 H16" />
  </IconBase>
);
