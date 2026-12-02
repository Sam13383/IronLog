import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const LayersIcon: IconComponent = ({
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
    <Path d="M12 3.4 L20.6 7.9 L12 12.4 L3.4 7.9 Z" />
    <Path d="M3.4 12 L12 16.5 L20.6 12" />
    <Path d="M3.4 16.2 L12 20.6 L20.6 16.2" />
  </IconBase>
);
