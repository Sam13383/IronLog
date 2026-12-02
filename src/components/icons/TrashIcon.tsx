import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const TrashIcon: IconComponent = ({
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
    <Path d="M3.8 6.6 H20.2" />
    <Path d="M9.5 6.6 V4.9 A0.9 0.9 0 0 1 10.4 4 H13.6 A0.9 0.9 0 0 1 14.5 4.9 V6.6" />
    <Path d="M5.9 6.6 L6.7 19.2 A1.8 1.8 0 0 0 8.5 20.8 H15.5 A1.8 1.8 0 0 0 17.3 19.2 L18.1 6.6" />
    <Path d="M10.2 10.4 V17" />
    <Path d="M13.8 10.4 V17" />
  </IconBase>
);
