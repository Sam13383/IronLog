import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const NoteIcon: IconComponent = ({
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
    <Path d="M6 3.8 H18 A2.4 2.4 0 0 1 20.4 6.2 V15.4 A2.4 2.4 0 0 1 18 17.8 H11 L7.4 20.8 V17.8 H6 A2.4 2.4 0 0 1 3.6 15.4 V6.2 A2.4 2.4 0 0 1 6 3.8 Z" />
    <Path d="M7.8 8.6 H16.2" />
    <Path d="M7.8 12.2 H13.4" />
  </IconBase>
);
