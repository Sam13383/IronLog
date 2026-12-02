import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const DownloadIcon: IconComponent = ({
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
    <Path d="M12 3.6 V14.7" />
    <Path d="M7.7 10.4 L12 14.7 L16.3 10.4" />
    <Path d="M4 15.9 V18.7 A1.8 1.8 0 0 0 5.8 20.5 H18.2 A1.8 1.8 0 0 0 20 18.7 V15.9" />
  </IconBase>
);
