import { Circle, Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const SunIcon: IconComponent = ({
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
    <Circle cx={12} cy={12} r={4.1} />
    <Path d="M18.6 12 L20.8 12" />
    <Path d="M16.67 16.67 L18.22 18.22" />
    <Path d="M12 18.6 L12 20.8" />
    <Path d="M7.33 16.67 L5.78 18.22" />
    <Path d="M5.4 12 L3.2 12" />
    <Path d="M7.33 7.33 L5.78 5.78" />
    <Path d="M12 5.4 L12 3.2" />
    <Path d="M16.67 7.33 L18.22 5.78" />
  </IconBase>
);
