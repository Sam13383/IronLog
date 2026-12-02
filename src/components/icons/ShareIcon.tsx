import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const ShareIcon: IconComponent = ({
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
    <Path d="M12 3.4 V14" />
    <Path d="M8.4 6.8 L12 3.4 L15.6 6.8" />
    <Path d="M8.2 10.4 H6 A1.8 1.8 0 0 0 4.2 12.2 V18.8 A1.8 1.8 0 0 0 6 20.6 H18 A1.8 1.8 0 0 0 19.8 18.8 V12.2 A1.8 1.8 0 0 0 18 10.4 H15.8" />
  </IconBase>
);
