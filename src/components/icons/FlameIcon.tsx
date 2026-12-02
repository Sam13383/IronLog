import { Path } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const FlameIcon: IconComponent = ({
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
    <Path d="M12.19 3.92 C13.03 7.49 16.61 9.18 17.92 11.91 C18.49 12.94 18.58 13.79 18.49 14.63 A6.58 6.58 0 0 1 5.51 14.63 C5.42 13.5 5.8 12.56 6.36 11.72 C6.27 13.03 7.49 14.44 9.18 15.01 C10.4 14.63 11.25 13.69 11.62 12.56 C11.91 11.44 11.34 10.59 10.78 9.84 C9.93 7.96 10.59 5.61 12.19 3.92 Z" />
  </IconBase>
);
