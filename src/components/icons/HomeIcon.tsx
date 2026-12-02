import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const HomeIcon: IconComponent = ({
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
    <Path d="M3.5 10.4 L12 3.6 L20.5 10.4 V18.6 A1.9 1.9 0 0 1 18.6 20.5 H5.4 A1.9 1.9 0 0 1 3.5 18.6 Z" />
    <Path d="M9.4 20.5 V14.6 A1.1 1.1 0 0 1 10.5 13.5 H13.5 A1.1 1.1 0 0 1 14.6 14.6 V20.5" />
  </IconBase>
);
