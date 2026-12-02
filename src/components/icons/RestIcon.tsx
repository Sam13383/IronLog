import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const RestIcon: IconComponent = ({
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
    <Path d="M6.4 3.4 H17.6" />
    <Path d="M6.4 20.6 H17.6" />
    <Path d="M7.8 3.4 V5.8 C7.8 8.6 10.1 10.5 12 12 C13.9 13.5 16.2 15.4 16.2 18.2 V20.6" />
    <Path d="M16.2 3.4 V5.8 C16.2 8.6 13.9 10.5 12 12 C10.1 13.5 7.8 15.4 7.8 18.2 V20.6" />
  </IconBase>
);
