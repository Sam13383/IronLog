import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const SparkleIcon: IconComponent = ({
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
    <Path d="M12 3.2 C12.6 7.4 16.6 11.4 20.8 12 C16.6 12.6 12.6 16.6 12 20.8 C11.4 16.6 7.4 12.6 3.2 12 C7.4 11.4 11.4 7.4 12 3.2 Z" />
  </IconBase>
);
