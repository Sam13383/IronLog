import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const TrophyIcon: IconComponent = ({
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
    <Path d="M7 4.2 H17 V10.6 A5 5 0 0 1 7 10.6 Z" />
    <Path d="M7 5.6 H5.6 A2.3 2.3 0 0 0 5.6 10.2 H6.9" />
    <Path d="M17 5.6 H18.4 A2.3 2.3 0 0 1 18.4 10.2 H17.1" />
    <Path d="M12 15.6 V19.8" />
    <Path d="M8.6 20.2 H15.4" />
  </IconBase>
);
