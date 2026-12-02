import { Circle } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const MoreIcon: IconComponent = ({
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
    <Circle cx={5.6} cy={12} r={1.6} fill={color} stroke="none" />
    <Circle cx={12} cy={12} r={1.6} fill={color} stroke="none" />
    <Circle cx={18.4} cy={12} r={1.6} fill={color} stroke="none" />
  </IconBase>
);
