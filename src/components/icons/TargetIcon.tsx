import { Circle } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const TargetIcon: IconComponent = ({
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
    <Circle cx={12} cy={12} r={4.6} />
    <Circle cx={12} cy={12} r={1.4} fill={color} stroke="none" />
  </IconBase>
);
