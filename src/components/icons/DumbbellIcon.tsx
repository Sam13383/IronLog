import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const DumbbellIcon: IconComponent = ({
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
    <Path d="M6.4 6.4 V17.6" />
    <Path d="M3.8 9.2 V14.8" />
    <Path d="M17.6 6.4 V17.6" />
    <Path d="M20.2 9.2 V14.8" />
    <Path d="M6.4 12 H17.6" />
  </IconBase>
);
