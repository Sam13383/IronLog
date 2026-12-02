import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const ExternalLinkIcon: IconComponent = ({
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
    <Path d="M13.6 4.4 H6.2 A1.8 1.8 0 0 0 4.4 6.2 V17.8 A1.8 1.8 0 0 0 6.2 19.6 H17.8 A1.8 1.8 0 0 0 19.6 17.8 V10.4" />
    <Path d="M15 3.6 H20.4 V9" />
    <Path d="M20.4 3.6 L12.6 11.4" />
  </IconBase>
);
