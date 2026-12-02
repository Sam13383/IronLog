import { Circle, Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const InfoIcon: IconComponent = ({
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
    <Circle cx={12} cy={12} r={8.4} />
    <Path d="M12 11.2 V16.4" />
    <Circle cx={12} cy={8.4} r={1.1} fill={color} stroke="none" />
  </IconBase>
);
