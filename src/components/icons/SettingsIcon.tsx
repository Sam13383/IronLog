import { Circle, Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const SettingsIcon: IconComponent = ({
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
    <Path d="M9.82 3.27 L14.18 3.27 L14.51 5.79 A6.7 6.7 0 0 1 16.12 6.72 L18.47 5.75 L20.65 9.52 L18.63 11.07 A6.7 6.7 0 0 1 18.63 12.93 L20.65 14.48 L18.47 18.25 L16.12 17.28 A6.7 6.7 0 0 1 14.51 18.21 L14.18 20.73 L9.82 20.73 L9.49 18.21 A6.7 6.7 0 0 1 7.88 17.28 L5.53 18.25 L3.35 14.48 L5.37 12.93 A6.7 6.7 0 0 1 5.37 11.07 L3.35 9.52 L5.53 5.75 L7.88 6.72 A6.7 6.7 0 0 1 9.49 5.79 Z" />
    <Circle cx={12} cy={12} r={3} />
  </IconBase>
);
