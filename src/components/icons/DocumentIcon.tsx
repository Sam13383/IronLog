import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const DocumentIcon: IconComponent = ({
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
    <Path d="M6 3.6 H13.8 L18.4 8.2 V19 A1.7 1.7 0 0 1 16.7 20.7 H6 A1.7 1.7 0 0 1 4.3 19 V5.3 A1.7 1.7 0 0 1 6 3.6 Z" />
    <Path d="M13.8 3.6 V8.2 H18.4" />
    <Path d="M7.9 12 H15.1" />
    <Path d="M7.9 15 H15.1" />
    <Path d="M7.9 17.9 H12.4" />
  </IconBase>
);
