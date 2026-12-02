import { Circle, Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const TimerIcon: IconComponent = ({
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
    <Circle cx={12} cy={13.7} r={7.1} />
    <Path d="M12 6.6 V3.6" />
    <Path d="M10.1 3.6 H13.9" />
    <Path d="M12 13.7 L14.7 11" />
  </IconBase>
);
